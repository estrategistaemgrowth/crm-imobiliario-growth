import { supabase, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-client";

/**
 * Fire-and-forget sync helper for Imoview lead updates.
 * Non-blocking — errors are logged but never thrown.
 */
export function syncLeadToImoview(
  leadId: string,
  action: "update_status" | "update_notes" | "update_contact" | "full_sync" | "sync_visit" | "agendar_visita_imovel" | "update_property" | "update_agent" | "incluir_atendimento",
  extra?: Record<string, any>,
) {
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/imoview-sync-lead-update`;
  supabase.auth.getSession().then(({ data }) => {
    const token = data?.session?.access_token;
    if (!token) return;
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ action, lead_id: leadId, ...extra }),
    })
      .then((res) => {
        if (!res.ok) console.warn(`[imoview-lead-sync] ${action} failed:`, res.status);
        else console.log(`[imoview-lead-sync] ${action} ok for lead ${leadId}`);
        return res.text();
      })
      .catch((err) => console.warn("[imoview-lead-sync] error:", err));
  });
}
