import { createClient } from "npm:@supabase/supabase-js@2";
import md5 from "npm:md5@2.3.0";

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

async function fetchWithTimeout(url: string, opts: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...opts, signal: controller.signal }); }
  finally { clearTimeout(timer); }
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
  if (cleaned.length >= 12 && cleaned.startsWith("55")) cleaned = cleaned.slice(2);
  if (cleaned.length >= 11 && cleaned.startsWith("0")) cleaned = cleaned.slice(1);
  return cleaned;
}

function md5Hex(input: string): string {
  return md5(input);
}

async function getCodigoAcesso(imoviewApiKey: string): Promise<{ code: string | null; userId?: number }> {
  const email = Deno.env.get("IMOVIEW_USER_EMAIL");
  const password = Deno.env.get("IMOVIEW_USER_PASSWORD");
  if (!email || !password) return { code: null };
  const md5Hash = md5Hex(password);
  const url = `${IMOVIEW_BASE}/Usuario/App_ValidarAcesso?email=${encodeURIComponent(email)}&senha=${encodeURIComponent(md5Hash)}`;
  const res = await fetchWithTimeout(url, { method: "GET", headers: { chave: imoviewApiKey } });
  if (!res.ok) return { code: null };
  const text = await res.text();
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(text); } catch { return { code: null }; }
  const code = String(parsed.codigoacesso ?? parsed.CodigoAcesso ?? "");
  const userId = Number(parsed.codigousuario ?? parsed.CodigoUsuario ?? 0);
  return { code: code || null, userId: userId || undefined };
}

async function fetchAllAtendimentos(
  imoviewApiKey: string,
  codigoAcesso: string,
  appUserId?: number,
): Promise<Record<string, unknown>[]> {
  const endpoints = [
    {
      url: `${IMOVIEW_BASE}/Lead/App_RetornarAtendimentos${appUserId ? `?codigoUsuario=${appUserId}` : ""}`,
      headers: { chave: imoviewApiKey, codigoacesso: codigoAcesso },
      name: "Lead/App_RetornarAtendimentos",
    },
    {
      url: `${IMOVIEW_BASE}/Atendimento/App_RetornarAtendimentos${appUserId ? `?codigoUsuario=${appUserId}` : ""}`,
      headers: { chave: imoviewApiKey, codigoacesso: codigoAcesso },
      name: "Atendimento/App_RetornarAtendimentos",
    },
    {
      url: `${IMOVIEW_BASE}/Atendimento/RetornarAtendimentos`,
      headers: { chave: imoviewApiKey },
      name: "Atendimento/RetornarAtendimentos",
    },
  ];

  for (const ep of endpoints) {
    try {
      console.log(`[batch-update] Trying ${ep.name} url=${ep.url}`);
      const res = await fetchWithTimeout(ep.url, { method: "GET", headers: ep.headers });
      if (!res.ok) {
        const text = await res.text();
        console.log(`[batch-update] ${ep.name} ${res.status}:`, text.substring(0, 300));
        continue;
      }
      const data = await res.json();
      const items = Array.isArray(data) ? data : (data?.lista ?? data?.atendimentos ?? data?.Atendimentos ?? data?.leads ?? data?.Leads ?? []);
      console.log(`[batch-update] ${ep.name} returned ${items.length} items`);
      if (items.length > 0) {
        console.log(`[batch-update] Sample keys:`, Object.keys(items[0]).join(", "));
        console.log(`[batch-update] Sample:`, JSON.stringify(items[0]).substring(0, 500));
        return items;
      }
    } catch (e) {
      console.warn(`[batch-update] ${ep.name} error:`, e);
    }
  }
  return [];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonRes({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonRes({ error: "Unauthorized" }, 401);
    const token = authHeader.replace("Bearer ", "");
    const isServiceRole = token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!isServiceRole) {
      const anonClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
      const { data: { user }, error } = await anonClient.auth.getUser(token);
      if (error || !user) return jsonRes({ error: "Unauthorized" }, 401);
      const supabaseAdmin = getServiceRoleAdmin();
      const { data: roleData } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id).single();
      if (roleData?.role !== "admin") return jsonRes({ error: "Admin only" }, 403);
    }

    const supabaseAdmin = getServiceRoleAdmin();
    const body = await req.json();
    const dryRun = body.dry_run === true;

    const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
    if (!imoviewApiKey) return jsonRes({ error: "IMOVIEW_API_KEY not configured" }, 500);

    const { data: settings } = await supabaseAdmin.from("integration_imoview_settings").select("enabled").limit(1).maybeSingle();
    if (!settings?.enabled) return jsonRes({ error: "Imoview disabled" }, 400);

    // Step 1: Get all leads with imoview_id = "synced" or "unknown"
    const { data: unresolvedMaps } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("local_id, imoview_id, metadata")
      .eq("entity_type", "lead")
      .in("imoview_id", ["synced", "unknown"]);

    if (!unresolvedMaps || unresolvedMaps.length === 0) {
      return jsonRes({ success: true, message: "All leads already have real Imoview IDs", total: 0 });
    }

    // Fetch Pulse lead phones
    const leadIds = unresolvedMaps.map((m) => m.local_id);
    const { data: pulseLeads } = await supabaseAdmin
      .from("leads")
      .select("id, name, phone, assigned_to, status, lead_category, property_code")
      .in("id", leadIds);

    if (!pulseLeads || pulseLeads.length === 0) {
      return jsonRes({ success: true, message: "No matching leads in DB", total: 0 });
    }

    // Build phone → Pulse lead map
    const phoneToLead = new Map<string, typeof pulseLeads[0]>();
    for (const lead of pulseLeads) {
      const ph = normalizePhone(lead.phone);
      if (ph) phoneToLead.set(ph, lead);
      // Also try with last 8 digits for fuzzy matching
      if (ph.length >= 8) phoneToLead.set(ph.slice(-8), lead);
    }

    // Step 2: Fetch ALL atendimentos from Imoview
    const { code: codigoAcesso, userId: appUserId } = await getCodigoAcesso(imoviewApiKey);
    if (!codigoAcesso) {
      return jsonRes({ error: "Could not authenticate with Imoview App_ API" }, 502);
    }
    console.log(`[batch-update] Authenticated, appUserId=${appUserId}`);

    const atendimentos = await fetchAllAtendimentos(imoviewApiKey, codigoAcesso, appUserId);

    if (atendimentos.length === 0) {
      return jsonRes({ success: false, error: "Could not fetch atendimentos from Imoview" }, 502);
    }

    // Step 3: Match by phone
    const agentMaps = await supabaseAdmin.from("imoview_sync_map").select("local_id, imoview_id").eq("entity_type", "agent");
    const agentIdMap = new Map<string, string>();
    for (const am of agentMaps.data ?? []) {
      agentIdMap.set(am.local_id, am.imoview_id);
    }

    let resolved = 0;
    let agentUpdated = 0;
    let skipped = 0;
    let errored = 0;
    const details: Array<{ lead: string; phone: string; imoview_id: number | null; action: string }> = [];

    for (const atd of atendimentos) {
      const atdPhone = normalizePhone(
        String(atd.telefone ?? atd.Telefone ?? atd.celular ?? atd.Celular ?? ""),
      );
      if (!atdPhone) continue;

      const atdId = Number(atd.codigo ?? atd.Codigo ?? atd.id ?? atd.Id ?? 0);
      if (!atdId) continue;

      // Try exact match, then last-8 match
      let lead = phoneToLead.get(atdPhone);
      if (!lead && atdPhone.length >= 8) {
        lead = phoneToLead.get(atdPhone.slice(-8));
      }
      if (!lead) continue;

      // Remove from map to avoid double-processing
      const leadPhone = normalizePhone(lead.phone);
      phoneToLead.delete(leadPhone);
      if (leadPhone.length >= 8) phoneToLead.delete(leadPhone.slice(-8));

      // Update sync map with real imoview ID
      if (!dryRun) {
        await supabaseAdmin
          .from("imoview_sync_map")
          .update({
            imoview_id: String(atdId),
            synced_at: new Date().toISOString(),
            metadata: { phone: leadPhone, resolved_from: "batch_atendimento_match" },
          })
          .eq("entity_type", "lead")
          .eq("local_id", lead.id);
      }
      resolved++;

      // Update agent assignment in Imoview
      const agentImoviewId = lead.assigned_to ? agentIdMap.get(lead.assigned_to) ?? null : null;
      if (agentImoviewId && !dryRun) {
        try {
          // Resolve unidade Imoview (locação=8129 vs venda=8897)
          let isRental = String((lead as Record<string, unknown>).lead_category ?? "").toLowerCase() === "locacao";
          if (!isRental && (lead as Record<string, unknown>).property_code) {
            const { data: prop } = await supabaseAdmin
              .from("imoview_properties")
              .select("transaction_type")
              .eq("imoview_code", String((lead as Record<string, unknown>).property_code))
              .eq("status", "active")
              .maybeSingle();
            const tx = String(prop?.transaction_type ?? "").toLowerCase();
            if (tx.includes("alug") || tx.includes("locaç") || tx.includes("locac")) isRental = true;
          }
          const finalidade = isRental ? 1 : 2;
          const codigounidade = isRental ? 8129 : 8897;

          const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/AtualizarLead`, {
            method: "POST",
            headers: { "Content-Type": "application/json", chave: imoviewApiKey },
            body: JSON.stringify({ id: atdId, codigousuario: Number(agentImoviewId), finalidade, codigounidade }),
          });
          if (res.ok) {
            agentUpdated++;
            details.push({ lead: lead.name, phone: leadPhone, imoview_id: atdId, action: "agent_updated" });
          } else {
            const resText = await res.text();
            errored++;
            details.push({ lead: lead.name, phone: leadPhone, imoview_id: atdId, action: `error: ${res.status} ${resText.substring(0, 100)}` });
          }
        } catch (e) {
          errored++;
          details.push({ lead: lead.name, phone: leadPhone, imoview_id: atdId, action: `error: ${e}` });
        }
        await new Promise((r) => setTimeout(r, 200));
      } else if (agentImoviewId && dryRun) {
        details.push({ lead: lead.name, phone: leadPhone, imoview_id: atdId, action: `would_update_agent_to_${agentImoviewId}` });
      } else {
        skipped++;
        details.push({ lead: lead.name, phone: leadPhone, imoview_id: atdId, action: "no_agent_mapping" });
      }
    }

    await supabaseAdmin.from("audit_events").insert({
      action: "IMOVIEW_BATCH_RESOLVE_AND_UPDATE",
      metadata: { resolved, agent_updated: agentUpdated, skipped, errored, dry_run: dryRun, total_atendimentos: atendimentos.length },
    });

    return jsonRes({
      success: true,
      dry_run: dryRun,
      total_unresolved: unresolvedMaps.length,
      total_atendimentos: atendimentos.length,
      resolved,
      agent_updated: agentUpdated,
      skipped,
      errored,
      details: details.slice(0, 100),
    });
  } catch (err) {
    console.error("[imoview-batch-update-agents] error:", err);
    return jsonRes({ error: err instanceof Error ? err.message : "Internal server error" }, 500);
  }
});
