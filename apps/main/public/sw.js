// Shows order alerts while the app is closed. It keeps no pages, so an update of the app is never held back.
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch { /* an empty alert still says something */ }
  e.waitUntil(registration.showNotification(m.title || 'राशन-वाला', { body: m.body || '', tag: m.tag || 'app', renotify: true, requireInteraction: true, vibrate: [400, 150, 400, 150, 400], data: { url: m.url || '/' } }));
});
addEventListener('notificationclick', e => {
  e.notification.close(); const { url } = e.notification.data;
  e.waitUntil((async () => {
    const open = (await clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => new URL(c.url).pathname === '/');
    if (open) { open.postMessage({ open: url }); try { await open.focus(); return; } catch { /* some phones refuse, so open a new one */ } }
    await clients.openWindow(`/?from=alert#${url}`);
  })());
});
