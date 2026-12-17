/**
 * Sync the PWA app icon badge with the unread notification count.
 * Uses the Badging API (Chrome 81+, Safari 16.4+ standalone).
 * Also syncs count to the Service Worker so push events maintain accurate badge.
 */
export function updateAppBadge(count: number) {
  try {
    if ("setAppBadge" in navigator) {
      if (count > 0) {
        (navigator as any).setAppBadge(count).catch(() => {});
      } else {
        (navigator as any).clearAppBadge().catch(() => {});
      }
    }

    // Sync badge count to Service Worker
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: "SET_BADGE_COUNT",
        count,
      });
    }
  } catch {
    // Badging API not available
  }
}
