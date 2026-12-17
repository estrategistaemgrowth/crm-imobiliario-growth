import { createClient } from "npm:@supabase/supabase-js@2";
import md5 from "npm:md5@2.3.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const IMOVIEW_BASE = "https://api.imoview.com.br";
const FETCH_TIMEOUT_MS = 15_000;

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function fetchWithTimeout(url: string, opts: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function md5Hex(input: string): string {
  return md5(input);
}

function normalizePhone(phone: string | null | undefined): string {
  if (!phone) return "";
  let cleaned = phone.replace(/\D/g, "");
  if (cleaned.length >= 12 && cleaned.startsWith("55")) cleaned = cleaned.substring(2);
  if (cleaned.length >= 11 && cleaned.startsWith("0")) cleaned = cleaned.substring(1);
  return cleaned;
}

function getField(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && v !== "") return String(v).trim();
  }
  return "";
}

function getServiceRoleAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

// ── Imoview App_ Authentication ──
async function getCodigoAcesso(imoviewApiKey: string): Promise<{ code: string | null; userId?: number }> {
  const email = Deno.env.get("IMOVIEW_USER_EMAIL");
  const password = Deno.env.get("IMOVIEW_USER_PASSWORD");
  if (!email || !password) {
    console.error("[imoview-import] Missing IMOVIEW_USER_EMAIL or IMOVIEW_USER_PASSWORD");
    return { code: null };
  }

  const md5Hash = md5Hex(password);
  console.log(`[imoview-import] Authenticating with email: ${email}, md5 length: ${md5Hash.length}`);

  const url = `${IMOVIEW_BASE}/Usuario/App_ValidarAcesso?email=${encodeURIComponent(email)}&senha=${encodeURIComponent(md5Hash)}`;
  const res = await fetchWithTimeout(url, { method: "GET", headers: { chave: imoviewApiKey } });

  const text = await res.text();
  console.log(`[imoview-import] Auth response status: ${res.status}, body: ${text.substring(0, 300)}`);

  if (!res.ok) return { code: null };

  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(text); } catch { return { code: null }; }

  const code = String(parsed.codigoacesso ?? parsed.CodigoAcesso ?? "");
  const userId = Number(parsed.codigousuario ?? parsed.CodigoUsuario ?? 0);

  return { code: code || null, userId: userId || undefined };
}

// ── Fetch atendimentos trying multiple endpoints ──
async function fetchAtendimentos(
  imoviewApiKey: string,
  codigoAcesso: string,
  appUserId?: number,
): Promise<{ data: Record<string, unknown>[]; endpoint: string } | null> {
  // Try multiple endpoints in order of preference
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
      console.log(`[imoview-import] Trying endpoint: ${ep.name}`);
      const res = await fetchWithTimeout(ep.url, { method: "GET", headers: ep.headers });

      if (!res.ok) {
        const text = await res.text();
        console.log(`[imoview-import] ${ep.name} returned ${res.status}: ${text.substring(0, 200)}`);
        continue;
      }

      const data = await res.json();
      const items: Record<string, unknown>[] = Array.isArray(data)
        ? data
        : (data?.lista ?? data?.atendimentos ?? data?.Atendimentos ?? data?.leads ?? data?.Leads ?? []);

      console.log(`[imoview-import] ${ep.name} returned ${items.length} items`);

      if (items.length > 0) {
        // Log first item structure for debugging
        console.log(`[imoview-import] Sample item keys: ${Object.keys(items[0]).join(", ")}`);
        console.log(`[imoview-import] Sample item: ${JSON.stringify(items[0]).substring(0, 500)}`);
      }

      return { data: items, endpoint: ep.name };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "error";
      console.log(`[imoview-import] ${ep.name} failed: ${msg}`);
    }
  }

  return null;
}

// ── Main Handler ──────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Auth: service role, cron (anon key), or admin user
  const authToken = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const isServiceRole = authToken === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const isCronCall = authToken === Deno.env.get("SUPABASE_ANON_KEY");

  if (!isServiceRole && !isCronCall) {
    if (!authToken) return jsonRes({ error: "Unauthorized" }, 401);

    const anonClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: { user }, error: authError } = await anonClient.auth.getUser(authToken);
    if (authError || !user) return jsonRes({ error: "Invalid token" }, 401);

    const supabaseAdmin = getServiceRoleAdmin();
    const { data: roleData } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id).single();
    if (roleData?.role !== "admin") return jsonRes({ error: "Admin only" }, 403);
  }

  const supabaseAdmin = getServiceRoleAdmin();

  try {
    // Check integration enabled
    const { data: settings } = await supabaseAdmin
      .from("integration_imoview_settings")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (!settings?.enabled) {
      return jsonRes({ success: false, error: "Imoview integration disabled" });
    }

    const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
    if (!imoviewApiKey) return jsonRes({ error: "IMOVIEW_API_KEY not configured" }, 500);

    // ── Step 1: Authenticate with Imoview ──
    const { code: codigoAcesso, userId: appUserId } = await getCodigoAcesso(imoviewApiKey);
    if (!codigoAcesso) {
      return jsonRes({ error: "Imoview authentication failed" }, 502);
    }

    // ── Step 2: Fetch atendimentos ──
    const result = await fetchAtendimentos(imoviewApiKey, codigoAcesso, appUserId);
    if (!result || result.data.length === 0) {
      return jsonRes({
        success: true,
        imported: 0,
        message: result ? "No atendimentos found" : "All Imoview endpoints returned errors",
        endpoint_used: result?.endpoint ?? "none",
      });
    }

    const atendimentos = result.data;
    console.log(`[imoview-import] Processing ${atendimentos.length} atendimentos from ${result.endpoint}`);

    // ── Step 3: Load sync map + agent mappings ──
    const { data: existingSyncs } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("imoview_id")
      .eq("entity_type", "atendimento");

    const importedIds = new Set((existingSyncs ?? []).map((s: { imoview_id: string }) => s.imoview_id));

    const { data: agentSyncs } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("imoview_id, local_id")
      .eq("entity_type", "agent");

    const agentMap = new Map<string, string>();
    for (const a of agentSyncs ?? []) agentMap.set(a.imoview_id, a.local_id);

    // Load existing leads for phone + email dedup
    const { data: existingLeads } = await supabaseAdmin
      .from("leads")
      .select("id, phone, email, status, assigned_to, first_contact_at")
      .order("created_at", { ascending: false });

    const phoneToLeadId = new Map<string, string>();
    const emailToLeadId = new Map<string, string>();
    for (const l of existingLeads ?? []) {
      // Phone dedup by last 6 digits
      const norm = normalizePhone(l.phone);
      if (norm && norm.length >= 6) {
        const suffix = norm.slice(-6);
        if (!phoneToLeadId.has(suffix)) phoneToLeadId.set(suffix, l.id);
      }
      // Email dedup (exact match, lowercase)
      if (l.email) {
        const emailKey = l.email.trim().toLowerCase();
        if (!emailToLeadId.has(emailKey)) emailToLeadId.set(emailKey, l.id);
      }
    }

    // Helper: build a map from lead_id → lead data for quick lookups
    const leadDataMap = new Map<string, { status: string; assigned_to: string | null; first_contact_at: string | null }>();
    for (const l of existingLeads ?? []) {
      leadDataMap.set(l.id, { status: l.status, assigned_to: l.assigned_to, first_contact_at: l.first_contact_at });
    }

    // ── Step 4: Process new atendimentos ──
    let imported = 0;
    let skipped = 0;
    let duplicates = 0;
    const errors: Array<{ imoview_id: string; error: string }> = [];

    for (const at of atendimentos) {
      const imoviewId = getField(at, "codigo", "Codigo", "codigoatendimento", "CodigoAtendimento", "id", "Id");
      if (!imoviewId) { skipped++; continue; }
      if (importedIds.has(imoviewId)) { skipped++; continue; }

      const nome = getField(at, "nome", "Nome", "nomecliente", "NomeCliente", "cliente", "Cliente", "nomepessoa", "NomePessoa");
      const telefone = getField(at, "telefone", "Telefone", "celular", "Celular", "fone", "Fone", "telefonecliente", "TelefoneCliente");
      const email = getField(at, "email", "Email", "emailcliente", "EmailCliente");
      const codigoCorretor = getField(at, "codigocorretor", "CodigoCorretor", "codigousuario", "CodigoUsuario");
      const codigoImovel = getField(at, "codigoimovel", "CodigoImovel", "codimovel", "CodImovel");
      const finalidade = getField(at, "finalidade", "Finalidade", "tipotransacao", "TipoTransacao");
      const midia = getField(at, "midia", "Midia", "midiaorigem", "MidiaOrigem");

      if (!nome && !telefone) { skipped++; continue; }

      // ── Dedup: check phone suffix AND email ──
      const normPhone = normalizePhone(telefone);
      const emailKey = email ? email.trim().toLowerCase() : "";
      let existingLeadId: string | null = null;

      // Priority: phone match first, then email
      if (normPhone && normPhone.length >= 6) {
        const suffix = normPhone.slice(-6);
        if (phoneToLeadId.has(suffix)) existingLeadId = phoneToLeadId.get(suffix)!;
      }
      if (!existingLeadId && emailKey && emailToLeadId.has(emailKey)) {
        existingLeadId = emailToLeadId.get(emailKey)!;
      }

      if (existingLeadId) {
        // Lead already exists in Pulse
        const cachedLead = leadDataMap.get(existingLeadId);

        // ── Sync agent assignment from Imoview → Pulse ──
        // ONLY if lead is untouched (novo + no first_contact)
        if (codigoCorretor && agentMap.has(codigoCorretor) && cachedLead) {
          const imoviewAgentId = agentMap.get(codigoCorretor)!;
          const isUntouched = cachedLead.status === "novo" && !cachedLead.first_contact_at;

          if (isUntouched && cachedLead.assigned_to !== imoviewAgentId) {
            console.log(`[imoview-import] Agent mismatch for UNTOUCHED lead ${existingLeadId}: Pulse=${cachedLead.assigned_to}, Imoview=${imoviewAgentId}. Reassigning to Imoview broker.`);

            const { data: transferResult } = await supabaseAdmin.rpc("transfer_lead", {
              p_lead_id: existingLeadId,
              p_to_user_id: imoviewAgentId,
              p_by_user_id: imoviewAgentId,
              p_to_name: null,
            });

            await supabaseAdmin.from("audit_events").insert({
              user_id: imoviewAgentId,
              lead_id: existingLeadId,
              action: "IMOVIEW_AGENT_SYNC",
              metadata: {
                imoview_atendimento: imoviewId,
                imoview_corretor: codigoCorretor,
                previous_agent: cachedLead.assigned_to,
                new_agent: imoviewAgentId,
                transfer_result: transferResult,
              },
            });
          } else if (!isUntouched && cachedLead.assigned_to !== imoviewAgentId) {
            console.log(`[imoview-import] SKIPPING agent sync for lead ${existingLeadId}: already attended (status=${cachedLead.status}, first_contact=${cachedLead.first_contact_at}, current_agent=${cachedLead.assigned_to})`);
          }
        }

        await supabaseAdmin.from("imoview_sync_map").upsert({
          entity_type: "atendimento",
          local_id: existingLeadId,
          imoview_id: imoviewId,
          synced_at: new Date().toISOString(),
          metadata: { nome, telefone, email: emailKey, duplicate: true, agent_synced: !!(codigoCorretor && agentMap.has(codigoCorretor)) },
        }, { onConflict: "entity_type,imoview_id" });
        importedIds.add(imoviewId);
        duplicates++;
        continue;
      }

      const isRental = finalidade?.toLowerCase().includes("aluguel") || finalidade?.toLowerCase().includes("locaç") || finalidade?.toLowerCase().includes("locac");

      // Map agent
      let assignedTo: string | null = null;
      if (codigoCorretor && agentMap.has(codigoCorretor)) {
        assignedTo = agentMap.get(codigoCorretor)!;
      }

      // Map source
      let source = "imoview";
      const midiaLower = midia.toLowerCase();
      if (midiaLower.includes("facebook") || midiaLower.includes("meta")) source = "meta_ads";
      else if (midiaLower.includes("google")) source = "google_ads";
      else if (midiaLower.includes("site") || midiaLower.includes("portal")) source = "website_form";
      else if (midiaLower.includes("indicação") || midiaLower.includes("indicacao")) source = "manual";

      try {
        const { data: newLead, error: insertErr } = await supabaseAdmin
          .from("leads")
          .insert({
            name: nome || "Lead Imoview",
            phone: normPhone || null,
            email: email || null,
            source,
            status: "novo",
            assigned_to: assignedTo,
            property_code: codigoImovel || null,
            lead_category: isRental ? "locacao" : null,
            notes: `Importado do Imoview · Atendimento ${imoviewId}${finalidade ? ` · ${finalidade}` : ""}${midia ? ` · Mídia: ${midia}` : ""}`,
          })
          .select("id")
          .single();

        if (insertErr || !newLead) {
          errors.push({ imoview_id: imoviewId, error: insertErr?.message ?? "insert failed" });
          continue;
        }

        // Save atendimento sync map
        await supabaseAdmin.from("imoview_sync_map").insert({
          entity_type: "atendimento",
          local_id: newLead.id,
          imoview_id: imoviewId,
          synced_at: new Date().toISOString(),
          metadata: { nome, telefone, codigoCorretor, finalidade, midia },
        });

        // Save lead sync map (prevents re-export to Imoview)
        await supabaseAdmin.from("imoview_sync_map").insert({
          entity_type: "lead",
          local_id: newLead.id,
          imoview_id: `imv-${imoviewId}`,
          synced_at: new Date().toISOString(),
          metadata: { phone: normPhone, imported_from_imoview: true },
        });

        // Auto-distribute if no agent and not rental
        if (!assignedTo && !isRental) {
          const { data: distResult } = await supabaseAdmin.rpc("auto_distribute_lead", { p_lead_id: newLead.id });
          console.log(`[imoview-import] Auto-distributed lead ${newLead.id}:`, JSON.stringify(distResult));
        }

        if (normPhone && normPhone.length >= 6) {
          phoneToLeadId.set(normPhone.slice(-6), newLead.id);
        }

        await supabaseAdmin.from("audit_events").insert({
          user_id: assignedTo,
          lead_id: newLead.id,
          action: "LEAD_IMPORTED_FROM_IMOVIEW",
          metadata: { imoview_atendimento: imoviewId, imoview_corretor: codigoCorretor, pulse_agent: assignedTo, finalidade, midia },
        });

        importedIds.add(imoviewId);
        imported++;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        errors.push({ imoview_id: imoviewId, error: msg });
      }
    }

    // Log
    await supabaseAdmin.from("integration_sync_logs").insert({
      integration: "imoview_import",
      status: errors.length > 0 ? "partial" : "success",
      triggered_by: null,
      items_processed: atendimentos.length,
      items_created: imported,
      items_updated: duplicates,
      items_errored: errors.length,
      error_details: errors.length > 0 ? errors : null,
      finished_at: new Date().toISOString(),
    });

    console.log(`[imoview-import] Done: imported=${imported}, duplicates=${duplicates}, skipped=${skipped}, errors=${errors.length}`);

    return jsonRes({
      success: true,
      endpoint_used: result.endpoint,
      total_atendimentos: atendimentos.length,
      imported,
      duplicates,
      skipped,
      errors: errors.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[imoview-import] Fatal error:", msg);
    return jsonRes({ error: msg }, 500);
  }
});
