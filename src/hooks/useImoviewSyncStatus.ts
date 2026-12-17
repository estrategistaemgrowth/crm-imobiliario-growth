import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useImoviewSyncStatus(leadIds: string[]) {
  const [syncedIds, setSyncedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (leadIds.length === 0) {
      setSyncedIds(new Set());
      return;
    }

    async function fetch() {
      const { data } = await supabase
        .from("imoview_sync_map")
        .select("local_id")
        .eq("entity_type", "lead")
        .in("local_id", leadIds);

      setSyncedIds(new Set((data ?? []).map((r) => r.local_id)));
    }

    fetch();
  }, [leadIds.join(",")]);

  return syncedIds;
}
