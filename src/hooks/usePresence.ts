import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

export type PresenceStatus = "online" | "busy" | "offline";

const HEARTBEAT_INTERVAL = 60_000; // 60 seconds

export function usePresence(userId: string | null) {
  const [status, setStatus] = useState<PresenceStatus>("offline");
  const [loading, setLoading] = useState(true);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Upsert presence to DB
  const upsertPresence = useCallback(async (newStatus: PresenceStatus) => {
    if (!userId) return;
    await supabase
      .from("corretor_presence")
      .upsert(
        { user_id: userId, status: newStatus, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
  }, [userId]);

  // Fetch initial status
  useEffect(() => {
    if (!userId) { setLoading(false); return; }

    async function init() {
      // Set online immediately
      await upsertPresence("online");
      setStatus("online");
      setLoading(false);
    }
    init();
  }, [userId, upsertPresence]);

  // Heartbeat: refresh updated_at every 30s
  useEffect(() => {
    if (!userId) return;

    heartbeatRef.current = setInterval(() => {
      upsertPresence(status === "offline" ? "online" : status);
    }, HEARTBEAT_INTERVAL);

    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    };
  }, [userId, status, upsertPresence]);

  // Visibility change: mark busy when hidden, online when visible
  useEffect(() => {
    if (!userId) return;

    function handleVisibility() {
      if (document.hidden) {
        // Don't mark offline, just stop heartbeat — presence will expire via 90s check
      } else {
        upsertPresence("online");
        setStatus("online");
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [userId, upsertPresence]);

  // Best-effort offline on unload (no sendBeacon — use supabase client directly)
  useEffect(() => {
    if (!userId) return;

    function handleUnload() {
      // Fire-and-forget — may or may not succeed
      supabase
        .from("corretor_presence")
        .upsert(
          { user_id: userId, status: "offline", updated_at: new Date().toISOString() },
          { onConflict: "user_id" }
        )
        .then(() => {});
    }

    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [userId]);

  const updateStatus = useCallback(async (newStatus: PresenceStatus) => {
    if (!userId) return;
    setStatus(newStatus);
    await upsertPresence(newStatus);
  }, [userId, upsertPresence]);

  return { status, loading, updateStatus };
}
