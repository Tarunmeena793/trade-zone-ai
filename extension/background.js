// Clicking the TradingT icon opens/closes the panel on any website.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.id || !/^https?:/.test(tab.url || '')) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'tradingt-toggle' });
  } catch (e) {
    // Content script not on this site yet: inject it, then open the panel.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    await chrome.tabs.sendMessage(tab.id, { type: 'tradingt-toggle' });
  }
});
