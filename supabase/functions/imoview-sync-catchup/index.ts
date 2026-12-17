import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const IMOVIEW_BASE = "https://api.imoview.com.br";
const FETCH_TIMEOUT_MS = 15_000;

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getServiceRoleAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

function normalizePhone(phone: string | null | undefined): string {
  if (!phone) return "";
  return phone.replace(/\D/g, "");
}

function mapSourceToMidia(source: string): string {
  // Nomes EXATOS cadastrados no Imoview
  const map: Record<string, string> = {
    meta_ads: "Meta ADS",
    facebook_ads: "Meta ADS",
    facebook: "Facebook",
    instagram: "Instagram",
    instagram_ads: "Meta ADS",
    google_ads: "Google ADS",
    google: "Google ADS",
    whatsapp: "Plantão Celular",
    whatsapp_ads: "Plantão Celular",
    landing_page: "Landing Page",
    website_form: "Site da imobiliária",
    site: "Site da imobiliária",
    imovelweb: "Imóvel Web",
    imovel_web: "Imóvel Web",
    email: "E-mail",
    trafego_pago: "Tráfego Pago",
    indicacao: "Indicação",
    "indicação": "Indicação",
    manual: "Indicação",
  };
  const key = String(source ?? "").toLowerCase().trim();
  return map[key] ?? "Outros";
}

async function fetchWithTimeout(url: string, opts: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // verify_jwt = false in config.toml — accept cron, service role, and internal calls

  const supabaseAdmin = getServiceRoleAdmin();

  try {
    // Check if integration is enabled
    const { data: settings } = await supabaseAdmin
      .from("integration_imoview_settings")
      .select("enabled, field_mapping")
      .limit(1)
      .maybeSingle();

    if (!settings?.enabled) {
      return jsonRes({ success: true, skipped: true, reason: "integration_disabled" });
    }

    const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
    if (!imoviewApiKey) {
      return jsonRes({ error: "IMOVIEW_API_KEY not configured" }, 500);
    }

    // Find leads with FIRST_MESSAGE_SENT done but not in imoview_sync_map
    const { data: completedTasks } = await supabaseAdmin
      .from("lead_tasks")
      .select("lead_id")
      .eq("task_type", "FIRST_MESSAGE_SENT")
      .eq("status", "done");

    const firstMsgLeadIds = (completedTasks ?? []).map((t: { lead_id: string }) => t.lead_id);

    if (firstMsgLeadIds.length === 0) {
      return jsonRes({ success: true, synced: 0, reason: "no_completed_tasks" });
    }

    // Get already synced lead IDs
    const { data: syncedEntries } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("local_id")
      .eq("entity_type", "lead");

    const syncedIds = new Set((syncedEntries ?? []).map((s: { local_id: string }) => s.local_id));

    // Filter to unsynced leads
    const unsyncedIds = firstMsgLeadIds.filter((id: string) => !syncedIds.has(id));

    if (unsyncedIds.length === 0) {
      return jsonRes({ success: true, synced: 0, reason: "all_caught_up" });
    }

    // Limit to 10 per run to avoid timeouts
    const batch = unsyncedIds.slice(0, 10);

    console.log(`[imoview-sync-catchup] Found ${unsyncedIds.length} unsynced leads, processing ${batch.length}`);

    // Fetch leads
    const { data: leads } = await supabaseAdmin
      .from("leads")
      .select("*")
      .in("id", batch);

    if (!leads || leads.length === 0) {
      return jsonRes({ success: true, synced: 0 });
    }

    // Build phone dedup set from synced entries
    const { data: allSynced } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("metadata")
      .eq("entity_type", "lead");

    const syncedPhones = new Set<string>();
    for (const s of allSynced ?? []) {
      const meta = s.metadata as Record<string, unknown> | null;
      const ph = normalizePhone(String(meta?.phone ?? ""));
      if (ph) syncedPhones.add(ph);
    }

    let synced = 0;
    let skipped = 0;
    const errors: Array<{ lead_id: string; error: string }> = [];

    for (const lead of leads) {
      // Phone dedup
      const normPhone = normalizePhone(lead.phone);
      if (normPhone && syncedPhones.has(normPhone)) {
        // Mark as synced (duplicate) to avoid retrying
        await supabaseAdmin.from("imoview_sync_map").upsert({
          entity_type: "lead",
          local_id: lead.id,
          imoview_id: "phone_dup",
          synced_at: new Date().toISOString(),
          metadata: { phone: normPhone, duplicate: true, catchup: true },
        }, { onConflict: "entity_type,local_id" });
        skipped++;
        continue;
      }

      // Resolve unidade Imoview (locação vs venda)
      let isRental = String((lead as Record<string, unknown>).lead_category ?? "").toLowerCase() === "locacao";
      if (!isRental && lead.property_code) {
        const { data: prop } = await supabaseAdmin
          .from("imoview_properties")
          .select("transaction_type")
          .eq("imoview_code", String(lead.property_code))
          .eq("status", "active")
          .maybeSingle();
        const tx = String(prop?.transaction_type ?? "").toLowerCase();
        if (tx.includes("alug") || tx.includes("locaç") || tx.includes("locac")) isRental = true;
      }
      const finalidade = isRental ? 1 : 2;
      const codigounidade = isRental ? 8129 : 8897;

      // Build payload
      const payload: Record<string, unknown> = {
        nome: lead.name,
        telefone: lead.phone,
        email: lead.email || "",
        midia: mapSourceToMidia(lead.source ?? "manual"),
        campanha: lead.campaign || "",
        anotacoes: [
          lead.campaign ? `Campanha: ${lead.campaign}` : "",
          lead.ad_set ? `Conjunto: ${lead.ad_set}` : "",
          lead.region ? `Região: ${lead.region}` : "",
          lead.notes ? `Obs: ${lead.notes}` : "",
          "Origem: Sistema LeadFlow (catchup)",
        ].filter(Boolean).join(" | "),
        finalidade,
        codigounidade,
      };
      // Só envia codigoimovel quando há imóvel de interesse
      if (lead.property_code) {
        payload.codigoimovel = String(lead.property_code);
      }

      // Lookup agent's Imoview ID — fallback to last assignment if assigned_to is NULL
      let agentIdForSync = lead.assigned_to;
      if (!agentIdForSync) {
        const { data: lastAssignment } = await supabaseAdmin
          .from("lead_assignments")
          .select("user_id")
          .eq("lead_id", lead.id)
          .order("assigned_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (lastAssignment?.user_id) {
          agentIdForSync = lastAssignment.user_id;
          console.log(`[imoview-sync-catchup] Using last assigned agent ${agentIdForSync} for lead ${lead.id}`);
        }
      }
      if (agentIdForSync) {
        const { data: agentSync } = await supabaseAdmin
          .from("imoview_sync_map")
          .select("imoview_id")
          .eq("entity_type", "agent")
          .eq("local_id", agentIdForSync)
          .maybeSingle();
        if (agentSync?.imoview_id) {
          payload.codigousuario = Number(agentSync.imoview_id);
          console.log(`[imoview-sync-catchup] Setting codigousuario=${agentSync.imoview_id} for agent ${agentIdForSync}`);
        }
      }

      try {
        console.log(`[imoview-sync-catchup] Sending lead ${lead.id} (${lead.name}) payload:`, JSON.stringify(payload));
        const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/IncluirLead`, {
          method: "POST",
          headers: { "Content-Type": "application/json", chave: imoviewApiKey },
          body: JSON.stringify(payload),
        });

        const body = await res.text();
        let parsedBody: Record<string, unknown> = {};
        try { parsedBody = JSON.parse(body); } catch { /* ignore */ }

        if (res.ok) {
          const imoviewId = String(parsedBody.id ?? parsedBody.Id ?? parsedBody.codigo ?? parsedBody.Codigo ?? "synced");
          await supabaseAdmin.from("imoview_sync_map").upsert({
            entity_type: "lead",
            local_id: lead.id,
            imoview_id: imoviewId,
            synced_at: new Date().toISOString(),
            metadata: { phone: normPhone, catchup: true },
          }, { onConflict: "entity_type,local_id" });

          if (normPhone) syncedPhones.add(normPhone);

          await supabaseAdmin.from("audit_events").insert({
            user_id: lead.assigned_to,
            lead_id: lead.id,
            action: "INTEGRATION_SUCCESS",
            metadata: { integration: "imoview", lead_name: lead.name, imoview_id: imoviewId, trigger: "catchup_cron" },
          });

          synced++;
          console.log(`[imoview-sync-catchup] Synced lead ${lead.id} (${lead.name})`);
        } else {
          errors.push({ lead_id: lead.id, error: `HTTP ${res.status}: ${body.substring(0, 200)}` });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        errors.push({ lead_id: lead.id, error: msg });
      }
    }

    // Log sync
    await supabaseAdmin.from("integration_sync_logs").insert({
      integration: "imoview_catchup",
      status: errors.length > 0 ? "partial" : "success",
      triggered_by: null,
      items_processed: leads.length,
      items_created: synced,
      items_updated: skipped,
      items_errored: errors.length,
      error_details: errors.length > 0 ? errors : null,
      finished_at: new Date().toISOString(),
    });

    console.log(`[imoview-sync-catchup] Done: synced=${synced}, skipped=${skipped}, errors=${errors.length}`);

    return jsonRes({ success: true, synced, skipped, errors: errors.length, remaining: unsyncedIds.length - batch.length });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[imoview-sync-catchup] Fatal:", msg);
    return jsonRes({ error: msg }, 500);
  }
});
