import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const JSON_HEADERS = { ...corsHeaders, "Content-Type": "application/json" };
const IMOVIEW_BASE = "https://api.imoview.com.br";
const FETCH_TIMEOUT_MS = 15_000;

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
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

function getServiceRoleAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

function normalizePhone(phone: string | null | undefined): string {
  if (!phone) return "";
  let cleaned = phone.replace(/\D/g, "");
  if (cleaned.length >= 12 && cleaned.startsWith("55")) cleaned = cleaned.substring(2);
  if (cleaned.length >= 11 && cleaned.startsWith("0")) cleaned = cleaned.substring(1);
  return cleaned;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const authToken = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const isServiceRole = authToken === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!isServiceRole) {
    const anonClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: { user }, error } = await anonClient.auth.getUser(authToken);
    if (error || !user) return jsonRes({ error: "Unauthorized" }, 401);
    const supabaseAdmin = getServiceRoleAdmin();
    const { data: roleData } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id).single();
    if (roleData?.role !== "admin") return jsonRes({ error: "Admin only" }, 403);
  }

  const supabaseAdmin = getServiceRoleAdmin();
  const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
  if (!imoviewApiKey) return jsonRes({ error: "IMOVIEW_API_KEY not configured" }, 500);

  try {
    // Find all leads with imoview_id = 'synced' (no real ID captured)
    const { data: syncedLeads } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("local_id")
      .eq("entity_type", "lead")
      .eq("imoview_id", "synced");

    if (!syncedLeads || syncedLeads.length === 0) {
      return jsonRes({ success: true, message: "No leads to fix", fixed: 0 });
    }

    const localIds = syncedLeads.map((s: { local_id: string }) => s.local_id);

    // Fetch leads
    const { data: leads } = await supabaseAdmin.from("leads").select("*").in("id", localIds);
    if (!leads) return jsonRes({ success: true, fixed: 0 });

    // Load agent Imoview map
    const { data: agentMaps } = await supabaseAdmin.from("imoview_sync_map").select("local_id, imoview_id").eq("entity_type", "agent");
    const agentImoviewMap = new Map<string, string>();
    for (const am of agentMaps ?? []) agentImoviewMap.set(am.local_id, am.imoview_id);

    let fixed = 0, skipped = 0, errors = 0;
    const results: Array<{ lead: string; status: string; detail?: string }> = [];

    for (const lead of leads) {
      // Find correct agent
      let correctAgentId = lead.assigned_to;
      if (!correctAgentId) {
        const { data: lastAssignment } = await supabaseAdmin
          .from("lead_assignments")
          .select("user_id")
          .eq("lead_id", lead.id)
          .order("assigned_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        correctAgentId = lastAssignment?.user_id ?? null;
      }

      const correctImoviewAgent = correctAgentId ? agentImoviewMap.get(correctAgentId) : null;

      // Re-send via IncluirLead with correct agent — Imoview will dedup by phone
      // and either update the existing record or return the ID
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

      const payload: Record<string, unknown> = {
        nome: lead.name,
        telefone: lead.phone,
        email: lead.email || "",
        midia: "Outros",
        campanha: lead.campaign || "",
        anotacoes: `Atualização de corretor via Pulse`,
        finalidade,
        codigounidade,
      };
      // Só envia codigoimovel quando há imóvel de interesse
      if (lead.property_code) {
        payload.codigoimovel = String(lead.property_code);
      }

      if (correctImoviewAgent) {
        payload.codigousuario = correctImoviewAgent;
      }

      try {
        const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/IncluirLead`, {
          method: "POST",
          headers: { "Content-Type": "application/json", chave: imoviewApiKey },
          body: JSON.stringify(payload),
        });
        const body = await res.text();
        let parsed: Record<string, unknown> = {};
        try { parsed = JSON.parse(body); } catch { /* ignore */ }

        const imoviewId = String(parsed.id ?? parsed.Id ?? parsed.codigo ?? parsed.Codigo ?? "");

        if (res.ok && imoviewId) {
          // Got real Imoview ID — update sync map
          await supabaseAdmin.from("imoview_sync_map").upsert({
            entity_type: "lead",
            local_id: lead.id,
            imoview_id: imoviewId,
            synced_at: new Date().toISOString(),
            metadata: { phone: normalizePhone(lead.phone), fixed: true },
          }, { onConflict: "entity_type,local_id" });

          // Now use AtualizarLead to ensure correct agent
          if (correctImoviewAgent) {
            const updateRes = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/AtualizarLead`, {
              method: "POST",
              headers: { "Content-Type": "application/json", chave: imoviewApiKey },
              body: JSON.stringify({ id: Number(imoviewId), codigousuario: Number(correctImoviewAgent), finalidade, codigounidade }),
            });
            const updateText = await updateRes.text();
            console.log(`[fix] Updated agent for ${lead.name} (${imoviewId}): ${updateRes.status}`);
          }

          const { data: agentProfile } = await supabaseAdmin.from("profiles").select("name").eq("id", correctAgentId).maybeSingle();
          fixed++;
          results.push({ lead: lead.name, status: "fixed", detail: `ID=${imoviewId}, agent→${agentProfile?.name ?? "?"}` });

          await supabaseAdmin.from("audit_events").insert({
            user_id: correctAgentId,
            lead_id: lead.id,
            action: "IMOVIEW_AGENT_FIX",
            metadata: { imoview_id: imoviewId, agent_imoview: correctImoviewAgent },
          });
        } else if (res.ok) {
          // OK but no ID returned
          skipped++;
          results.push({ lead: lead.name, status: "ok_no_id", detail: body.substring(0, 100) });
        } else {
          errors++;
          results.push({ lead: lead.name, status: "api_error", detail: `HTTP ${res.status}: ${body.substring(0, 100)}` });
        }
      } catch (err: unknown) {
        errors++;
        const msg = err instanceof Error ? err.message : "Unknown error";
        results.push({ lead: lead.name, status: "error", detail: msg });
      }
    }

    console.log(`[fix-agent-mismatch] Done: fixed=${fixed}, skipped=${skipped}, errors=${errors}`);
    return jsonRes({ success: true, fixed, skipped, errors, total: leads.length, results });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[fix-agent-mismatch] Fatal:", msg);
    return jsonRes({ error: msg }, 500);
  }
});
