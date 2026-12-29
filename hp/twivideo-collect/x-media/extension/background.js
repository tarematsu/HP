// Relay POSTs go through the service worker: fetches from the
// content script to loopback are blocked by x.com's CSP.
chrome.runtime.onMessage.addListener((msg) => {
  fetch('http://127.0.0.1:17332/' + msg.kind, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(msg.payload || {}),
  }).catch(() => {});
});
