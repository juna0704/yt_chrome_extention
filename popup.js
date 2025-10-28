import { getActiveTabURL } from "./utils.js";

const addNewBookmark = (bookmarks, bookmark) => {
  const bookmarkTitleElement = document.createElement("div");
  const controlsElement = document.createElement("div");
  const newBookmarkElement = document.createElement("div");

  bookmarkTitleElement.textContent = bookmark.desc;
  bookmarkTitleElement.className = "bookmark-title";
  controlsElement.className = "bookmark-controls";

  setBookmarkAttributes("play", onPlay, controlsElement);
  setBookmarkAttributes("delete", onDelete, controlsElement);

  newBookmarkElement.id = "bookmark-" + bookmark.time;
  newBookmarkElement.className = "bookmark";
  newBookmarkElement.setAttribute("timestamp", bookmark.time);

  newBookmarkElement.appendChild(bookmarkTitleElement);
  newBookmarkElement.appendChild(controlsElement);
  bookmarks.appendChild(newBookmarkElement);
};

const viewBookmarks = (currentBookmarks = []) => {
  const bookmarksElement = document.getElementById("bookmarks");
  bookmarksElement.innerHTML = "";

  if (currentBookmarks.length > 0) {
    for (let i = 0; i < currentBookmarks.length; i++) {
      const bookmark = currentBookmarks[i];
      addNewBookmark(bookmarksElement, bookmark);
    }
  } else {
    bookmarksElement.innerHTML = '<i class="row">No bookmarks to show</i>';
  }

  return;
};

const onPlay = async (e) => {
  const bookmarkTime = e.target.parentNode.parentNode.getAttribute("timestamp");
  const activeTab = await getActiveTabURL();

  chrome.tabs.sendMessage(activeTab.id, {
    type: "PLAY",
    value: parseFloat(bookmarkTime),
  });
};

const onDelete = async (e) => {
  const activeTab = await getActiveTabURL();
  const bookmarkTime = e.target.parentNode.parentNode.getAttribute("timestamp");
  const bookmarkElementToDelete = document.getElementById(
    "bookmark-" + bookmarkTime
  );

  bookmarkElementToDelete.parentNode.removeChild(bookmarkElementToDelete);

  chrome.tabs.sendMessage(
    activeTab.id,
    {
      type: "DELETE",
      value: parseFloat(bookmarkTime),
    },
    (response) => {
      if (response && response.success) {
        viewBookmarks(response.bookmarks);
      }
    }
  );
};

const setBookmarkAttributes = (src, eventListener, controlParentElement) => {
  const controlElement = document.createElement("img");

  controlElement.src = "assets/" + src + ".png";
  controlElement.title = src;
  controlElement.addEventListener("click", eventListener);
  controlParentElement.appendChild(controlElement);
};

// Helper function to format time
const getTime = (t) => {
  var date = new Date(0);
  date.setSeconds(t);
  return date.toISOString().substr(11, 8);
};

// Helper function to parse time string (HH:MM:SS) to seconds
const parseTimeToSeconds = (timeString) => {
  const parts = timeString.split(":");
  if (parts.length === 3) {
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    const seconds = parseInt(parts[2], 10);
    return hours * 3600 + minutes * 60 + seconds;
  } else if (parts.length === 2) {
    const minutes = parseInt(parts[0], 10);
    const seconds = parseInt(parts[1], 10);
    return minutes * 60 + seconds;
  } else if (parts.length === 1) {
    return parseInt(parts[0], 10);
  }
  return 0;
};

// Get video title from the page
const getVideoTitle = async () => {
  const activeTab = await getActiveTabURL();

  return new Promise((resolve) => {
    chrome.tabs.sendMessage(
      activeTab.id,
      {
        type: "GET_VIDEO_TITLE",
      },
      (response) => {
        if (response && response.title) {
          resolve(response.title);
        } else {
          resolve("YouTube Video");
        }
      }
    );
  });
};

// CSV Upload functionality
const setupCSVUpload = () => {
  const csvUploadBtn = document.getElementById("upload-csv-btn");
  const csvFileInput = document.getElementById("csv-file-input");

  if (csvUploadBtn && csvFileInput) {
    csvUploadBtn.addEventListener("click", () => {
      csvFileInput.click();
    });

    csvFileInput.addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;

      if (!file.name.toLowerCase().endsWith(".csv")) {
        alert("Please select a CSV file");
        return;
      }

      try {
        const csvText = await readFile(file);
        const bookmarks = parseCSVBookmarks(csvText);

        if (bookmarks.length === 0) {
          alert("No valid bookmarks found in the CSV file");
          return;
        }

        const activeTab = await getActiveTabURL();
        const queryParameters = activeTab.url.split("?")[1];
        const urlParameters = new URLSearchParams(queryParameters);
        const currentVideo = urlParameters.get("v");

        if (!currentVideo) {
          alert("Could not determine current video ID");
          return;
        }

        // Get existing bookmarks
        chrome.storage.local.get([currentVideo], (data) => {
          const existingBookmarks = data[currentVideo]
            ? JSON.parse(data[currentVideo])
            : [];

          // Merge and sort bookmarks
          const allBookmarks = [...existingBookmarks, ...bookmarks];
          const uniqueBookmarks = removeDuplicateBookmarks(allBookmarks);
          const sortedBookmarks = uniqueBookmarks.sort(
            (a, b) => a.time - b.time
          );

          // Save to storage
          chrome.storage.local.set(
            {
              [currentVideo]: JSON.stringify(sortedBookmarks),
            },
            () => {
              if (chrome.runtime.lastError) {
                console.error(
                  "Error saving bookmarks:",
                  chrome.runtime.lastError
                );
                alert("Error saving bookmarks");
              } else {
                alert(`Successfully imported ${bookmarks.length} bookmarks!`);
                viewBookmarks(sortedBookmarks);
              }
            }
          );
        });
      } catch (error) {
        console.error("Error processing CSV file:", error);
        alert("Error processing CSV file: " + error.message);
      }

      // Clear the file input
      csvFileInput.value = "";
    });
  }
};

// Read file as text
const readFile = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = (e) => reject(new Error("Error reading file"));
    reader.readAsText(file);
  });
};

// Parse CSV content and extract bookmarks
const parseCSVBookmarks = (csvText) => {
  const lines = csvText.split("\n");
  const bookmarks = [];

  for (let i = 1; i < lines.length; i++) {
    // Skip header row
    const line = lines[i].trim();
    if (!line) continue;

    try {
      const columns = parseCSVLine(line);

      if (columns.length >= 4) {
        const index = columns[0];
        const description = columns[1];
        const timeString = columns[2];
        const seconds = parseFloat(columns[3]);

        // Validate the data
        if (description && timeString && !isNaN(seconds) && seconds >= 0) {
          bookmarks.push({
            time: seconds,
            desc: description.trim(),
          });
        }
      }
    } catch (error) {
      console.warn("Error parsing CSV line:", line, error);
    }
  }

  return bookmarks;
};

// Simple CSV line parser (handles quoted fields)
const parseCSVLine = (line) => {
  const columns = [];
  let current = "";
  let inQuotes = false;
  let i = 0;

  while (i < line.length) {
    const char = line[i];

    if (char === '"' && !inQuotes) {
      inQuotes = true;
    } else if (char === '"' && inQuotes) {
      if (line[i + 1] === '"') {
        // Escaped quote
        current += '"';
        i++; // Skip next quote
      } else {
        inQuotes = false;
      }
    } else if (char === "," && !inQuotes) {
      columns.push(current.trim());
      current = "";
    } else {
      current += char;
    }

    i++;
  }

  columns.push(current.trim());
  return columns;
};

// Remove duplicate bookmarks (based on time)
const removeDuplicateBookmarks = (bookmarks) => {
  const seen = new Set();
  return bookmarks.filter((bookmark) => {
    const key = Math.floor(bookmark.time); // Round to nearest second for duplicate detection
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

// Export functions
const setupExcelExport = () => {
  const excelBtn = document.getElementById("export-excel-btn");
  if (excelBtn) {
    excelBtn.addEventListener("click", async () => {
      const activeTab = await getActiveTabURL();
      const queryParameters = activeTab.url.split("?")[1];
      const urlParameters = new URLSearchParams(queryParameters);
      const currentVideo = urlParameters.get("v");

      chrome.storage.local.get([currentVideo], async (data) => {
        const currentVideoBookmarks = data[currentVideo]
          ? JSON.parse(data[currentVideo])
          : [];

        if (currentVideoBookmarks.length === 0) {
          alert("No bookmarks to export");
          return;
        }

        const videoTitle = await getVideoTitle();
        const sanitizedTitle = videoTitle.replace(/[<>:"/\\|?*]/g, "");

        const rows = currentVideoBookmarks.map((b, i) => ({
          Index: i + 1,
          Description: b.desc,
          Time: getTime(b.time),
          Seconds: b.time,
          URL: `https://www.youtube.com/watch?v=${currentVideo}&t=${Math.floor(
            b.time
          )}s`,
        }));

        const headerRow = {
          Index: "Video Title:",
          Description: sanitizedTitle,
          Time: "",
          Seconds: "",
          URL: `https://www.youtube.com/watch?v=${currentVideo}`,
        };

        const finalData = [headerRow, {}, ...rows];

        const worksheet = XLSX.utils.json_to_sheet(finalData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Bookmarks");

        const colWidths = [
          { wch: 8 },
          { wch: 40 },
          { wch: 12 },
          { wch: 10 },
          { wch: 60 },
        ];
        worksheet["!cols"] = colWidths;

        XLSX.writeFile(workbook, `${sanitizedTitle}_Bookmarks.xlsx`);
      });
    });
  }
};

const setupCSVExport = () => {
  const csvBtn = document.getElementById("export-csv-btn");
  if (csvBtn) {
    csvBtn.addEventListener("click", async () => {
      const activeTab = await getActiveTabURL();
      const queryParameters = activeTab.url.split("?")[1];
      const urlParameters = new URLSearchParams(queryParameters);
      const currentVideo = urlParameters.get("v");

      chrome.storage.local.get([currentVideo], async (data) => {
        const currentVideoBookmarks = data[currentVideo]
          ? JSON.parse(data[currentVideo])
          : [];

        if (currentVideoBookmarks.length === 0) {
          alert("No bookmarks to export");
          return;
        }

        const videoTitle = await getVideoTitle();
        const sanitizedTitle = videoTitle.replace(/[<>:"/\\|?*]/g, "");

        let csvContent = "Index,Description,Time,Seconds,URL\n";

        currentVideoBookmarks.forEach((bookmark, index) => {
          const row = [
            index + 1,
            `"${bookmark.desc.replace(/"/g, '""')}"`,
            getTime(bookmark.time),
            bookmark.time,
            `https://www.youtube.com/watch?v=${currentVideo}&t=${Math.floor(
              bookmark.time
            )}s`,
          ];
          csvContent += row.join(",") + "\n";
        });

        const blob = new Blob([csvContent], {
          type: "text/csv;charset=utf-8;",
        });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", `${sanitizedTitle}_Bookmarks.csv`);
        link.style.visibility = "hidden";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      });
    });
  }
};

const setupExportAll = () => {
  const exportAllBtn = document.getElementById("export-all-btn");
  if (exportAllBtn) {
    exportAllBtn.addEventListener("click", async () => {
      chrome.storage.local.get(null, async (allData) => {
        const allBookmarks = [];

        for (const [videoId, bookmarksJson] of Object.entries(allData)) {
          try {
            const bookmarks = JSON.parse(bookmarksJson);
            if (Array.isArray(bookmarks) && bookmarks.length > 0) {
              bookmarks.forEach((bookmark, index) => {
                allBookmarks.push({
                  VideoID: videoId,
                  VideoURL: `https://www.youtube.com/watch?v=${videoId}`,
                  Index: index + 1,
                  Description: bookmark.desc,
                  Time: getTime(bookmark.time),
                  Seconds: bookmark.time,
                  BookmarkURL: `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(
                    bookmark.time
                  )}s`,
                });
              });
            }
          } catch (error) {
            console.error("Error parsing bookmarks for video:", videoId, error);
          }
        }

        if (allBookmarks.length === 0) {
          alert("No bookmarks found to export");
          return;
        }

        const worksheet = XLSX.utils.json_to_sheet(allBookmarks);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "All Bookmarks");

        const colWidths = [
          { wch: 15 },
          { wch: 50 },
          { wch: 8 },
          { wch: 40 },
          { wch: 12 },
          { wch: 10 },
          { wch: 60 },
        ];
        worksheet["!cols"] = colWidths;

        const timestamp = new Date().toISOString().split("T")[0];
        XLSX.writeFile(workbook, `YouTube_All_Bookmarks_${timestamp}.xlsx`);
      });
    });
  }
};

document.addEventListener("DOMContentLoaded", async () => {
  const activeTab = await getActiveTabURL();

  // Check if we have a valid YouTube URL
  if (!activeTab.url.includes("youtube.com/watch")) {
    const container = document.getElementsByClassName("container")[0];
    container.innerHTML =
      '<div class="title">This is not a youtube video page.</div>';
    return;
  }

  const queryParameters = activeTab.url.split("?")[1];
  const urlParameters = new URLSearchParams(queryParameters);
  const currentVideo = urlParameters.get("v");

  if (currentVideo) {
    chrome.storage.local.get([currentVideo], (data) => {
      if (chrome.runtime.lastError) {
        console.error("Error fetching bookmarks:", chrome.runtime.lastError);
        viewBookmarks([]);
        return;
      }

      const currentVideoBookmarks = data[currentVideo]
        ? JSON.parse(data[currentVideo])
        : [];

      console.log("Loaded bookmarks:", currentVideoBookmarks);
      viewBookmarks(currentVideoBookmarks);
    });
  } else {
    const container = document.getElementsByClassName("container")[0];
    container.innerHTML = '<div class="title">Could not find video ID.</div>';
  }

  // Setup all event listeners after DOM is loaded
  setupExcelExport();
  setupCSVExport();
  setupExportAll();
  setupCSVUpload();
});
