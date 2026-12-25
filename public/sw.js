/* eslint-disable no-restricted-globals */
// Dedicated Service Worker for Merchant Web Push Order Alerts & Notification Click Routing

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title.trim()
    : 'New Order Received!';
  const body = typeof payload.body === 'string' && payload.body.trim()
    ? payload.body.trim()
    : 'Open your dashboard to accept and prepare the order.';
  const icon = typeof payload.icon === 'string' && payload.icon.trim()
    ? payload.icon.trim()
    : '/pwa-192x192.png';
  const targetUrl =
    payload.data && typeof payload.data.url === 'string' && payload.data.url.startsWith('/')
      ? payload.data.url
      : '/dashboard';

  const options = {
    body,
    icon,
    badge: '/pwa-192x192.png',
    vibrate: [200, 100, 200, 100, 300],
    tag: 'new-order',
    renotify: true,
    requireInteraction: true,
    data: {
      url: targetUrl,
      orderId: payload.data && payload.data.orderId ? String(payload.data.orderId) : undefined,
      orderCode: payload.data && payload.data.orderCode ? String(payload.data.orderCode) : undefined,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === 'string' &&
    event.notification.data.url.startsWith('/')
      ? event.notification.data.url
      : '/dashboard';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === self.location.origin) {
            if (clientUrl.pathname.includes('/dashboard') && 'focus' in client) {
              return client.focus();
            }
          }
        } catch {
          // ignore malformed client URL
        }
      }

      for (const client of clientList) {
        try {
          if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
            if ('navigate' in client) {
              return client.navigate(rawUrl).then(() => client.focus());
            }
            return client.focus();
          }
        } catch {
          // ignore
        }
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(rawUrl);
      }
      return undefined;
    })
  );
});
