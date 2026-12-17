// Push event handler for PWA notifications

// Track badge count in SW scope
let badgeCount = 0;

self.addEventListener("push", (event) => {
  if (!event.data) return;

  try {
    const data = event.data.json();
    const options = {
      body: data.body || "",
      icon: data.icon || "/pwa-192x192.png",
      badge: data.badge || "/pwa-192x192.png",
      tag: data.tag || "pulse-notification",
      renotify: true,
      vibrate: [200, 100, 200],
      data: {
        url: data.url || "/",
      },
    };

    event.waitUntil(
      self.registration.showNotification(data.title || "Pulse", options).then(() => {
        // Increment app icon badge with count
        badgeCount++;
        if (self.navigator && self.navigator.setAppBadge) {
          self.navigator.setAppBadge(badgeCount).catch(() => {});
        }
      })
    );
  } catch (e) {
    console.error("[SW Push] Error:", e);
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = event.notification.data?.url || "/";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Decrement badge count; clear if zero
      badgeCount = Math.max(0, badgeCount - 1);
      if (self.navigator) {
        if (badgeCount > 0 && self.navigator.setAppBadge) {
          self.navigator.setAppBadge(badgeCount).catch(() => {});
        } else if (self.navigator.clearAppBadge) {
          self.navigator.clearAppBadge().catch(() => {});
        }
      }

      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return clients.openWindow(url);
    }),
  );
});

// Listen for messages from the main app to sync badge count
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SET_BADGE_COUNT") {
    badgeCount = event.data.count || 0;
    if (self.navigator) {
      if (badgeCount > 0 && self.navigator.setAppBadge) {
        self.navigator.setAppBadge(badgeCount).catch(() => {});
      } else if (self.navigator.clearAppBadge) {
        self.navigator.clearAppBadge().catch(() => {});
      }
    }
  }
});
