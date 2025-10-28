// Background script for YouTube Bookmark Extension

// Listen for tab updates to detect YouTube video changes
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (
    changeInfo.status === "complete" &&
    tab.url &&
    tab.url.includes("youtube.com/watch")
  ) {
    const queryParameters = tab.url.split("?")[1];
    const urlParameters = new URLSearchParams(queryParameters);
    const videoId = urlParameters.get("v");

    if (videoId) {
      // Send message to content script about new video
      chrome.tabs
        .sendMessage(tabId, {
          type: "NEW",
          videoId: videoId,
        })
        .catch((error) => {
          // Silently handle cases where content script isn't ready yet
          console.log("Content script not ready yet, will retry");
        });
    }
  }
});

// Listen for messages from popup or content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Handle different message types
  if (request.type === "GET_CURRENT_TAB") {
    // Get current active tab
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        sendResponse({ tab: tabs[0] });
      }
    });
    return true; // Keep message channel open for async response
  }

  // Forward messages to content script if needed
  if (request.type === "PLAY" || request.type === "DELETE") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, request, (response) => {
          sendResponse(response);
        });
      }
    });
    return true; // Keep message channel open for async response
  }
});

// Handle extension installation
chrome.runtime.onInstalled.addListener(() => {
  console.log("YouTube Bookmark Extension installed");
});
