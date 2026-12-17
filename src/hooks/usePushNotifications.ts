import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

const VAPID_PUBLIC_KEY: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? "";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from(rawData, (char) => char.charCodeAt(0));
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true
  );
}

export type PushPermissionStatus = "granted" | "denied" | "default" | "unsupported";

const PUSH_DISMISSED_KEY = "push-permission-dismissed";
const PUSH_DISMISS_DAYS = 3;

function isPushDismissed(): boolean {
  try {
    const val = localStorage.getItem(PUSH_DISMISSED_KEY);
    if (!val) return false;
    const ts = parseInt(val, 10);
    if (isNaN(ts)) return false;
    return Date.now() - ts < PUSH_DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export function usePushNotifications(userId: string | null) {
  const [permissionStatus, setPermissionStatus] = useState<PushPermissionStatus>("default");
  const [showBanner, setShowBanner] = useState(false);

  // Check current permission status
  useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPermissionStatus("unsupported");
      return;
    }
    setPermissionStatus(Notification.permission as PushPermissionStatus);
  }, []);

  // Determine if we should show the permission banner
  useEffect(() => {
    if (!userId) return;
    if (permissionStatus === "granted" || permissionStatus === "denied" || permissionStatus === "unsupported") {
      setShowBanner(false);
      return;
    }
    // On iOS, push only works in standalone (PWA) mode
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (isIOS && !isStandalone()) {
      setShowBanner(false);
      return;
    }
    if (isPushDismissed()) {
      setShowBanner(false);
      return;
    }
    // Show banner after a delay
    const timer = setTimeout(() => setShowBanner(true), 2000);
    return () => clearTimeout(timer);
  }, [userId, permissionStatus]);

  const subscribe = useCallback(async () => {
    if (!userId || !VAPID_PUBLIC_KEY) return false;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;

    try {
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        const permission = await Notification.requestPermission();
        setPermissionStatus(permission as PushPermissionStatus);
        if (permission !== "granted") {
          console.log("[Push] Permission denied");
          return false;
        }

        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as any,
        });
      }

      const sub = subscription.toJSON();
      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: userId,
          endpoint: sub.endpoint!,
          p256dh: sub.keys!.p256dh!,
          auth: sub.keys!.auth!,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,endpoint" },
      );

      if (error) {
        console.error("[Push] Failed to save subscription:", error.message);
        return false;
      }
      console.log("[Push] Subscription saved successfully");
      setShowBanner(false);
      setPermissionStatus("granted");
      return true;
    } catch (err) {
      console.error("[Push] Subscribe error:", err);
      return false;
    }
  }, [userId]);

  // Auto-subscribe on non-iOS platforms where permission is already granted
  useEffect(() => {
    if (!userId) return;
    if (permissionStatus !== "granted") return;
    // Re-register subscription silently (e.g., after token refresh)
    const timer = setTimeout(subscribe, 3000);
    return () => clearTimeout(timer);
  }, [userId, permissionStatus, subscribe]);

  // On non-iOS, auto-request after delay (Android/desktop handle this fine)
  useEffect(() => {
    if (!userId) return;
    if (permissionStatus !== "default") return;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (isIOS) return; // iOS requires user gesture
    const timer = setTimeout(subscribe, 5000);
    return () => clearTimeout(timer);
  }, [userId, permissionStatus, subscribe]);

  function dismissBanner() {
    try {
      localStorage.setItem(PUSH_DISMISSED_KEY, Date.now().toString());
    } catch {
      // Ignore storage failures in private mode or restricted browsers.
    }
    setShowBanner(false);
  }

  return { permissionStatus, showBanner, requestPermission: subscribe, dismissBanner };
}
