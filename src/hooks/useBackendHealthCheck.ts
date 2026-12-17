import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase-client';

type HealthStatus = 'healthy' | 'degraded' | 'down' | 'checking';

const CHECK_INTERVAL_MS = 60_000; // 1 min normal
const RETRY_INTERVAL_MS = 15_000; // 15s when down
const MAX_CONSECUTIVE_FAILURES = 2;

export function useBackendHealthCheck() {
  const [status, setStatus] = useState<HealthStatus>('healthy');
  const failCount = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const checkHealth = useCallback(async () => {
    try {
      // Lightweight query — just hit the DB with a trivial select
      const { error } = await supabase
        .from('profiles')
        .select('id')
        .limit(1)
        .maybeSingle();

      if (error) {
        // Auth errors (JWT expired, etc.) are NOT backend health issues
        if (error.message?.includes('JWT') || error.code === 'PGRST301') {
          failCount.current = 0;
          setStatus('healthy');
          return;
        }
        throw error;
      }

      // Success — reset
      if (failCount.current > 0) {
        failCount.current = 0;
        setStatus('healthy');
      }
    } catch {
      failCount.current += 1;
      if (failCount.current >= MAX_CONSECUTIVE_FAILURES) {
        setStatus('down');
      } else {
        setStatus('degraded');
      }
    }
  }, []);

  useEffect(() => {
    // Initial check after 5s (let the app boot)
    const initialTimer = setTimeout(checkHealth, 5_000);

    return () => clearTimeout(initialTimer);
  }, [checkHealth]);

  useEffect(() => {
    const interval = status === 'down' || status === 'degraded'
      ? RETRY_INTERVAL_MS
      : CHECK_INTERVAL_MS;

    timerRef.current = setInterval(checkHealth, interval);
    return () => clearInterval(timerRef.current);
  }, [status, checkHealth]);

  return { status };
}
