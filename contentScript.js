(() => {
  let youtubeLeftControls, youtubePlayer;
  let currentVideo = "";
  let currentVideoBookmarks = [];

  const fetchBookmarks = () => {
    return new Promise((resolve) => {
      if (!currentVideo) {
        resolve([]);
        return;
      }

      chrome.storage.local.get([currentVideo], (obj) => {
        if (chrome.runtime.lastError) {
          console.error("Error fetching bookmarks:", chrome.runtime.lastError);
          resolve([]);
        } else {
          resolve(obj[currentVideo] ? JSON.parse(obj[currentVideo]) : []);
        }
      });
    });
  };

  const addNewBookmarkEventHandler = async () => {
    try {
      // Ensure we have a valid video ID
      if (!currentVideo) {
        console.error("No current video ID");
        return;
      }

      // Get current time from the player
      const currentTime = youtubePlayer.currentTime;

      if (isNaN(currentTime)) {
        console.error("Invalid current time");
        return;
      }

      const newBookmark = {
        time: currentTime,
        desc: "Bookmark at " + getTime(currentTime),
      };

      // Fetch existing bookmarks
      currentVideoBookmarks = await fetchBookmarks();

      // Add new bookmark and sort by time
      const updatedBookmarks = [...currentVideoBookmarks, newBookmark].sort(
        (a, b) => a.time - b.time
      );

      // Save to storage
      chrome.storage.local.set(
        {
          [currentVideo]: JSON.stringify(updatedBookmarks),
        },
        () => {
          if (chrome.runtime.lastError) {
            console.error("Error saving bookmark:", chrome.runtime.lastError);
          } else {
            console.log("Bookmark saved successfully:", newBookmark);
            currentVideoBookmarks = updatedBookmarks;

            // Enhanced visual feedback
            const bookmarkBtn =
              document.getElementsByClassName("bookmark-btn")[0];
            if (bookmarkBtn) {
              bookmarkBtn.style.backgroundColor = "rgba(76, 175, 80, 0.3)";
              bookmarkBtn.style.transform = "scale(1.1)";
              bookmarkBtn.style.transition = "all 0.3s ease";

              setTimeout(() => {
                bookmarkBtn.style.backgroundColor = "transparent";
                bookmarkBtn.style.transform = "scale(1)";
              }, 300);
            }
          }
        }
      );
    } catch (error) {
      console.error("Error adding bookmark:", error);
    }
  };

  const createBookmarkButton = () => {
    // Create bookmark button with SVG icon
    const bookmarkBtn = document.createElement("button");
    bookmarkBtn.className = "ytp-button bookmark-btn";
    bookmarkBtn.title = "Click to bookmark current timestamp";

    // SVG bookmark icon
    const svgIcon = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z"/>
      </svg>
    `;

    bookmarkBtn.innerHTML = svgIcon;

    // Style to match YouTube buttons
    bookmarkBtn.style.width = "50";
    bookmarkBtn.style.height = "50px";
    bookmarkBtn.style.background = "white";
    bookmarkBtn.style.border = "none";
    bookmarkBtn.style.color = "blue";
    bookmarkBtn.style.cursor = "pointer";
    bookmarkBtn.style.padding = "8px";
    bookmarkBtn.style.borderRadius = "2px";
    bookmarkBtn.style.display = "flex";
    bookmarkBtn.style.alignItems = "center";
    bookmarkBtn.style.justifyContent = "center";
    bookmarkBtn.style.opacity = "0.9";
    bookmarkBtn.style.transition = "all 0.2s ease";

    // Add hover effects
    bookmarkBtn.addEventListener("mouseenter", () => {
      bookmarkBtn.style.backgroundColor = "rgba(255, 255, 255, 0.1)";
      bookmarkBtn.style.opacity = "1";
    });

    bookmarkBtn.addEventListener("mouseleave", () => {
      bookmarkBtn.style.backgroundColor = "transparent";
      bookmarkBtn.style.opacity = "0.9";
    });

    // Add click event listener
    bookmarkBtn.addEventListener("click", addNewBookmarkEventHandler);

    return bookmarkBtn;
  };

  const newVideoLoaded = async () => {
    try {
      // Check if bookmark button already exists
      const bookmarkBtnExists =
        document.getElementsByClassName("bookmark-btn")[0];

      // Fetch bookmarks for current video
      currentVideoBookmarks = await fetchBookmarks();

      if (!bookmarkBtnExists) {
        // Find YouTube controls and player with retry logic
        const findElements = () => {
          youtubeLeftControls =
            document.getElementsByClassName("ytp-left-controls")[0];
          youtubePlayer = document.getElementsByClassName("video-stream")[0];

          return youtubeLeftControls && youtubePlayer;
        };

        // Retry finding elements up to 10 times with 500ms intervals
        let attempts = 0;
        const maxAttempts = 10;

        const tryCreateButton = () => {
          if (findElements()) {
            const bookmarkBtn = createBookmarkButton();
            youtubeLeftControls.appendChild(bookmarkBtn);
            console.log("Bookmark button created and added successfully");
          } else {
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(tryCreateButton, 500);
            } else {
              console.error(
                "Could not find YouTube controls or player after",
                maxAttempts,
                "attempts"
              );
            }
          }
        };

        tryCreateButton();
      }
    } catch (error) {
      console.error("Error in newVideoLoaded:", error);
    }
  };

  // Get video title
  const getVideoTitle = () => {
    const titleElement =
      document.querySelector("h1.ytd-video-primary-info-renderer") ||
      document.querySelector("h1.title") ||
      document.querySelector("title");
    return titleElement ? titleElement.textContent.trim() : "YouTube Video";
  };

  // Initialize current video from URL
  const initializeCurrentVideo = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const videoId = urlParams.get("v");
    if (videoId) {
      currentVideo = videoId;
      console.log("Current video initialized:", currentVideo);
      return true;
    }
    return false;
  };

  // Message listener - handle messages from background script and popup
  chrome.runtime.onMessage.addListener((obj, sender, response) => {
    try {
      const { type, value, videoId } = obj;

      if (type === "NEW") {
        currentVideo = videoId;
        console.log("New video loaded:", currentVideo);
        newVideoLoaded();
        response({ success: true });
      } else if (type === "PLAY") {
        if (youtubePlayer) {
          youtubePlayer.currentTime = value;
          response({ success: true });
        } else {
          response({ success: false, error: "Player not found" });
        }
      } else if (type === "DELETE") {
        currentVideoBookmarks = currentVideoBookmarks.filter(
          (b) => b.time != value
        );
        chrome.storage.local.set(
          {
            [currentVideo]: JSON.stringify(currentVideoBookmarks),
          },
          () => {
            if (chrome.runtime.lastError) {
              console.error(
                "Error deleting bookmark:",
                chrome.runtime.lastError
              );
              response({
                success: false,
                error: chrome.runtime.lastError.message,
              });
            } else {
              response({ success: true, bookmarks: currentVideoBookmarks });
            }
          }
        );
        return true; // Keep message channel open for async response
      } else if (type === "GET_VIDEO_TITLE") {
        const title = getVideoTitle();
        response({ success: true, title: title });
      }
    } catch (error) {
      console.error("Error handling message:", error);
      response({ success: false, error: error.message });
    }
  });

  // Initialize on page load
  const initialize = () => {
    if (initializeCurrentVideo()) {
      // Wait for YouTube player to load, then initialize
      const initializeWhenReady = () => {
        if (document.getElementsByClassName("video-stream")[0]) {
          newVideoLoaded();
        } else {
          setTimeout(initializeWhenReady, 1000);
        }
      };

      initializeWhenReady();
    }
  };

  // Run initialization
  initialize();

  // Also listen for URL changes (for YouTube's SPA navigation)
  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      // Remove existing button before creating new one
      const existingBtn = document.getElementsByClassName("bookmark-btn")[0];
      if (existingBtn) {
        existingBtn.remove();
      }
      setTimeout(initialize, 1000); // Delay to let YouTube load
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
})();

const getTime = (t) => {
  var date = new Date(0);
  date.setSeconds(t);
  return date.toISOString().substr(11, 8);
};
