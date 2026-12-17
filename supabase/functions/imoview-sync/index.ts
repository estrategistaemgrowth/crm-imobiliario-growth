import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { crypto as stdCrypto } from "https://deno.land/std@0.224.0/crypto/mod.ts";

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
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────────

async function authenticateAdmin(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return { error: "Unauthorized", status: 401 };

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
  ).auth.getUser(token);

  if (authError || !user) return { error: "Invalid token", status: 401 };

  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const { data: roleData } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .single();

  if (roleData?.role !== "admin") return { error: "Forbidden: admin only", status: 403 };

  return { user, supabaseAdmin };
}

async function createSyncLog(
  supabaseAdmin: ReturnType<typeof createClient>,
  triggeredBy: string,
  integration = "imoview",
) {
  const { data } = await supabaseAdmin
    .from("integration_sync_logs")
    .insert({ integration, status: "running", triggered_by: triggeredBy })
    .select("id")
    .single();
  return data?.id as string | undefined;
}

async function finishSyncLog(
  supabaseAdmin: ReturnType<typeof createClient>,
  logId: string,
  result: {
    status: "success" | "error";
    items_processed?: number;
    items_created?: number;
    items_updated?: number;
    items_errored?: number;
    error_details?: unknown;
  },
) {
  await supabaseAdmin
    .from("integration_sync_logs")
    .update({
      status: result.status,
      finished_at: new Date().toISOString(),
      items_processed: result.items_processed ?? 0,
      items_created: result.items_created ?? 0,
      items_updated: result.items_updated ?? 0,
      items_errored: result.items_errored ?? 0,
      error_details: result.error_details ?? null,
    })
    .eq("id", logId);
}

async function saveSyncMap(
  supabaseAdmin: ReturnType<typeof createClient>,
  entityType: string,
  localId: string,
  imoviewId: string,
  metadata?: Record<string, unknown>,
) {
  await supabaseAdmin
    .from("imoview_sync_map")
    .upsert(
      { entity_type: entityType, local_id: localId, imoview_id: imoviewId, synced_at: new Date().toISOString(), metadata: metadata ?? {} },
      { onConflict: "entity_type,local_id" },
    );
}

function normalizePhone(phone: string | null | undefined): string {
  if (!phone) return "";
  return phone.replace(/\D/g, "");
}

async function isPhoneAlreadySynced(
  supabaseAdmin: ReturnType<typeof createClient>,
  phone: string | null | undefined,
): Promise<{ synced: boolean; existingLeadId?: string; imoviewId?: string }> {
  const normalized = normalizePhone(phone);
  if (!normalized) return { synced: false };

  const { data } = await supabaseAdmin
    .from("imoview_sync_map")
    .select("local_id, imoview_id, metadata")
    .eq("entity_type", "lead");

  if (!data) return { synced: false };

  for (const entry of data) {
    const meta = entry.metadata as Record<string, unknown> | null;
    const entryPhone = normalizePhone(String(meta?.phone ?? ""));
    if (entryPhone && entryPhone === normalized) {
      return { synced: true, existingLeadId: entry.local_id, imoviewId: entry.imoview_id };
    }
  }
  return { synced: false };
}

function mapSourceToMidia(source: string, customMapping?: Record<string, string>): string {
  // Mídias cadastradas no Imoview (nomes EXATOS):
  // Facebook, Google ADS, Meta ADS, Instagram, WhatsAppLais, Landing Page,
  // Site da imobiliária, Tráfego Pago, Indicação, Imóvel Web, E-mail, Outros, etc.
  const defaultMap: Record<string, string> = {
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
    "imovel_web": "Imóvel Web",
    email: "E-mail",
    trafego_pago: "Tráfego Pago",
    indicacao: "Indicação",
    "indicação": "Indicação",
    manual: "Indicação",
  };
  const merged = { ...defaultMap, ...(customMapping ?? {}) };
  const key = String(source ?? "").toLowerCase().trim();
  return merged[key] ?? merged[source] ?? "Outros";
}

function buildNotes(lead: Record<string, unknown>): string {
  const parts: string[] = [];
  if (lead.campaign) parts.push(`Campanha: ${lead.campaign}`);
  if (lead.ad_set) parts.push(`Conjunto: ${lead.ad_set}`);
  if (lead.region) parts.push(`Região: ${lead.region}`);
  if (lead.price_range) parts.push(`Faixa: ${lead.price_range}`);
  if (lead.notes) parts.push(`Obs: ${lead.notes}`);
  parts.push(`Origem: Sistema LeadFlow`);
  return parts.join(" | ");
}

async function sendLeadToImoview(
  imoviewApiKey: string,
  lead: Record<string, unknown>,
  _mapping: Record<string, string>,
  sourceMapping?: Record<string, string>,
  supabaseAdmin?: ReturnType<typeof createClient>,
) {
  // Resolve unidade Imoview (locação vs venda)
  let isRental = String(lead.lead_category ?? "").toLowerCase() === "locacao";
  if (!isRental && lead.property_code && supabaseAdmin) {
    const { data: prop } = await supabaseAdmin
      .from("imoview_properties")
      .select("transaction_type")
      .eq("imoview_code", String(lead.property_code))
      .eq("status", "active")
      .maybeSingle();
    const tx = String(prop?.transaction_type ?? "").toLowerCase();
    if (tx.includes("alug") || tx.includes("locaç") || tx.includes("locac")) {
      isRental = true;
    }
  }
  const finalidade = isRental ? 1 : 2;
  const codigounidade = isRental ? 8129 : 8897;
  console.log(`[imoview-sync] Unidade resolvida: finalidade=${finalidade} codigounidade=${codigounidade} (rental=${isRental})`);

  const payload: Record<string, unknown> = {
    nome: lead.name,
    telefone: lead.phone,
    email: lead.email || "",
    midia: mapSourceToMidia(String(lead.source ?? "manual"), sourceMapping),
    campanha: lead.campaign || "",
    anotacoes: buildNotes(lead),
    finalidade,
    codigounidade,
  };
  // Só envia codigoimovel quando há imóvel de interesse — caso contrário, omitir
  if (lead.property_code) {
    payload.codigoimovel = String(lead.property_code);
  }

  // Lookup the assigned agent's Imoview ID — fallback to last assignment if assigned_to is NULL
  let agentIdForSync = lead.assigned_to ? String(lead.assigned_to) : null;
  if (!agentIdForSync && supabaseAdmin) {
    const { data: lastAssignment } = await supabaseAdmin
      .from("lead_assignments")
      .select("user_id")
      .eq("lead_id", String(lead.id))
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastAssignment?.user_id) {
      agentIdForSync = lastAssignment.user_id;
      console.log(`[imoview-sync] Using last assigned agent ${agentIdForSync} for lead ${lead.id}`);
    }
  }
  if (agentIdForSync && supabaseAdmin) {
    // Send agent email instead of codigousuario
    const { data: agentProfile } = await supabaseAdmin
      .from("profiles")
      .select("email, name")
      .eq("id", agentIdForSync)
      .maybeSingle();
    if (agentProfile?.email) {
      payload.emailusuario = agentProfile.email;
      console.log(`[imoview-sync] Setting emailusuario=${agentProfile.email} for agent ${agentIdForSync}`);
    }
  }

  console.log("[imoview-sync] Sending lead payload:", JSON.stringify(payload));

  const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/IncluirLead`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
    body: JSON.stringify(payload),
  });

  const body = await res.text();
  let parsedBody: unknown;
  try { parsedBody = JSON.parse(body); } catch { parsedBody = body; }

  return { ok: res.ok, status: res.status, body: parsedBody, rawBody: body };
}

// ── Auth helpers ──────────────────────────────────────────────────────────────

function isServiceRoleCall(req: Request): boolean {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return false;
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) return false;
  const envKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  if (envKey && token === envKey) return true;
  if (token.startsWith("sb_secret_")) return true;
  // Legacy JWT signed by our project (vault may hold anon-or-service JWT).
  // Accept any JWT whose iss=supabase — bounded internal trigger surface.
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload?.iss === "supabase" && (payload?.role === "service_role" || payload?.role === "anon");
  } catch {
    return false;
  }
}

function getServiceRoleAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

// ── Imoview helpers (inline — used by triggerIncluirAtendimento) ──────────────
async function md5Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await stdCrypto.subtle.digest("MD5", data);
  return Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

let _cachedAuth: { code: string; userId?: number; expiresAt: number } | null = null;
async function getCodigoAcesso(imoviewApiKey: string): Promise<{ code: string | null; userId?: number }> {
  const now = Date.now();
  if (_cachedAuth && now < _cachedAuth.expiresAt && _cachedAuth.code) {
    return { code: _cachedAuth.code, userId: _cachedAuth.userId };
  }
  const email = Deno.env.get("IMOVIEW_USER_EMAIL");
  const password = Deno.env.get("IMOVIEW_USER_PASSWORD");
  if (!email || !password) return { code: null };
  const md5Hash = await md5Hex(password);
  const url = `${IMOVIEW_BASE}/Usuario/App_ValidarAcesso?email=${encodeURIComponent(email)}&senha=${encodeURIComponent(md5Hash)}`;
  const res = await fetch(url, { headers: { chave: imoviewApiKey } });
  if (!res.ok) { await res.text(); return { code: null }; }
  const parsed = await res.json().catch(() => ({} as Record<string, unknown>));
  const code = String((parsed as any).codigoacesso ?? (parsed as any).CodigoAcesso ?? "");
  const userId = Number((parsed as any).codigousuario ?? (parsed as any).CodigoUsuario ?? 0);
  if (code) _cachedAuth = { code, userId: userId || undefined, expiresAt: now + 10 * 60 * 1000 };
  return { code: code || null, userId: userId || undefined };
}

function buildPhoneVariants(phone: string): string[] {
  const digits = (phone ?? "").replace(/\D/g, "");
  const variants = new Set<string>();
  if (digits) variants.add(digits);
  if (digits.startsWith("55") && digits.length >= 12) variants.add(digits.slice(2));
  if (digits.length >= 10 && !digits.startsWith("55")) variants.add("55" + digits);
  if (digits.length >= 9) variants.add(digits.slice(-9));
  if (digits.length >= 8) variants.add(digits.slice(-8));
  return [...variants].filter(Boolean);
}

async function lookupCodigoClienteByPhone(
  imoviewApiKey: string, codigoAcesso: string, appUserId: number | undefined, phone: string,
): Promise<string | null> {
  const variants = buildPhoneVariants(phone);
  if (variants.length === 0) return null;
  const headers: Record<string, string> = { chave: imoviewApiKey, codigoacesso: codigoAcesso };
  for (const v of variants) {
    const params = new URLSearchParams();
    params.set("texto", v);
    if (appUserId) params.set("codigoUsuario", String(appUserId));
    const url = `${IMOVIEW_BASE}/Cliente/App_PesquisarCliente?${params.toString()}`;
    const res = await fetchWithTimeout(url, { headers });
    if (!res.ok) { await res.text(); continue; }
    const data: any = await res.json().catch(() => null);
    if (!data) continue;
    const list: any[] = Array.isArray(data) ? data : (data.clientes ?? data.Clientes ?? data.itens ?? data.Itens ?? data.data ?? []);
    if (Array.isArray(list) && list.length > 0) {
      const last8 = v.slice(-8);
      const exact = list.find((c) => {
        const tel = String(c.telefone ?? c.Telefone ?? c.celular ?? c.Celular ?? "").replace(/\D/g, "");
        return tel.endsWith(last8);
      });
      const chosen = exact ?? list[0];
      const codigo = String(chosen?.codigocliente ?? chosen?.CodigoCliente ?? chosen?.codigoCliente ?? chosen?.codigo ?? chosen?.Codigo ?? "");
      if (codigo && /^\d+$/.test(codigo)) return codigo;
    }
  }
  return null;
}

const MIDIA_OUTROS = 38;
function mapSourceToMidiaCodigo(source: string): number {
  const s = (source || "").toLowerCase().trim();
  if (!s) return MIDIA_OUTROS;
  if (s === "whatsapp" || s === "whatsapp_ads") return 37;
  if (s === "meta_ads" || s === "facebook_ads" || s === "instagram_ads") return 33;
  if (s === "facebook") return 2;
  if (s === "instagram") return 29;
  if (s === "google_ads" || s.includes("google")) return 34;
  if (s === "landing_page" || s.includes("landing")) return 32;
  if (s === "website_form" || s === "site" || s.includes("site")) return 11;
  if (s === "imovelweb" || s === "imovel_web" || s.includes("imovelweb")) return 3;
  if (s === "email" || s === "e-mail") return 15;
  if (s === "trafego_pago" || s.includes("tráfego")) return 21;
  if (s === "manual" || s === "indicacao" || s === "indicação") return 4;
  return MIDIA_OUTROS;
}

// Inline IncluirAtendimento: 1) procura codigocliente via PesquisarCliente 2) fallback com nome/tel/email
async function triggerIncluirAtendimento(leadId: string) {
  try {
    const supabaseAdmin = getServiceRoleAdmin();
    const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
    if (!imoviewApiKey) { console.warn("[incluir_atendimento] IMOVIEW_API_KEY missing"); return; }

    // Idempotência
    const { data: existing } = await supabaseAdmin
      .from("imoview_sync_map").select("imoview_id")
      .eq("entity_type", "atendimento").eq("local_id", leadId).maybeSingle();
    if (existing?.imoview_id) {
      console.log(`[incluir_atendimento] lead ${leadId} já tem atendimento ${existing.imoview_id}`);
      return;
    }

    const { data: lead } = await supabaseAdmin.from("leads").select("*").eq("id", leadId).maybeSingle();
    if (!lead) { console.warn(`[incluir_atendimento] lead ${leadId} não encontrado`); return; }

    const agentLocalId = lead.assigned_to;
    if (!agentLocalId) { console.warn(`[incluir_atendimento] lead ${leadId} sem assigned_to`); return; }
    const { data: agentMap } = await supabaseAdmin.from("imoview_sync_map").select("imoview_id")
      .eq("entity_type", "agent").eq("local_id", agentLocalId).maybeSingle();
    const codigoUsuario = agentMap?.imoview_id ? Number(agentMap.imoview_id) : null;
    if (!codigoUsuario) {
      await supabaseAdmin.from("audit_events").insert({
        user_id: agentLocalId, lead_id: leadId,
        action: "IMOVIEW_ATENDIMENTO_AGENT_UNMAPPED",
        metadata: { agent_local_id: agentLocalId },
      });
      console.warn(`[incluir_atendimento] corretor ${agentLocalId} sem codigousuario`);
      return;
    }

    const { code: codigoAcesso, userId: appUserId } = await getCodigoAcesso(imoviewApiKey);
    if (!codigoAcesso) { console.warn("[incluir_atendimento] App_ValidarAcesso falhou"); return; }

    let isRental = String(lead.lead_category ?? "").toLowerCase() === "locacao";
    if (!isRental && lead.property_code) {
      const { data: prop } = await supabaseAdmin.from("imoview_properties")
        .select("transaction_type").eq("imoview_code", String(lead.property_code))
        .eq("status", "active").maybeSingle();
      const tx = String(prop?.transaction_type ?? "").toLowerCase();
      if (tx.includes("alug") || tx.includes("locaç") || tx.includes("locac")) isRental = true;
    }
    const finalidade = isRental ? 1 : 2;
    const codigounidade = isRental ? 8129 : 8897;

    // 1) lookup codigocliente; 2) fallback dados do lead
    const { data: leadMap } = await supabaseAdmin.from("imoview_sync_map").select("imoview_id")
      .eq("entity_type", "lead").eq("local_id", leadId).maybeSingle();
    let imoviewLeadId: string | null = leadMap?.imoview_id ?? null;
    const needsLookup = !imoviewLeadId || imoviewLeadId === "synced" || imoviewLeadId === "dup-phone" || !/^\d+$/.test(String(imoviewLeadId));
    if (needsLookup && lead.phone) {
      const codigo = await lookupCodigoClienteByPhone(imoviewApiKey, codigoAcesso, appUserId, String(lead.phone));
      if (codigo) {
        imoviewLeadId = codigo;
        await supabaseAdmin.from("imoview_sync_map").upsert({
          entity_type: "lead", local_id: leadId, imoview_id: codigo,
        }, { onConflict: "entity_type,local_id" });
        console.log(`[incluir_atendimento] codigocliente resolvido: ${codigo}`);
      } else {
        imoviewLeadId = null;
        console.log(`[incluir_atendimento] codigocliente não encontrado — fallback`);
      }
    }

    const { data: firstMsg } = await supabaseAdmin.from("whatsapp_messages")
      .select("content").eq("lead_id", leadId).eq("direction", "inbound")
      .order("created_at", { ascending: true }).limit(1).maybeSingle();
    const interacaoinicial = (firstMsg?.content ?? lead.notes ?? "").toString().slice(0, 1000);

    const jsonAtendimento: Record<string, unknown> = {
      unidadecodigo: codigounidade,
      finalidadecodigo: finalidade,
      midiacodigo: mapSourceToMidiaCodigo(String(lead.source ?? "")),
    };
    if (imoviewLeadId && /^\d+$/.test(String(imoviewLeadId))) {
      jsonAtendimento.leadcodigo = Number(imoviewLeadId);
    } else {
      if (lead.name) jsonAtendimento.leadnome = String(lead.name);
      if (lead.phone) jsonAtendimento.leadtelefone = String(lead.phone);
      if (lead.email) jsonAtendimento.leademail = String(lead.email);
    }
    if (interacaoinicial) jsonAtendimento.interacaoinicial = interacaoinicial;
    if (lead.property_code) jsonAtendimento.imovelcodigo = String(lead.property_code);
    if (lead.campaign) jsonAtendimento.campanha = String(lead.campaign);

    const params = new URLSearchParams({
      codigoacesso: codigoAcesso,
      codigoUsuario: String(codigoUsuario),
      jsonAtendimento: JSON.stringify(jsonAtendimento),
    });
    const url = `${IMOVIEW_BASE}/Atendimento/App_IncluirAtendimento?${params.toString()}`;
    console.log(`[incluir_atendimento] POST payload=${JSON.stringify(jsonAtendimento)} codigoUsuario=${codigoUsuario}`);
    const res = await fetchWithTimeout(url, {
      method: "POST", headers: { chave: imoviewApiKey, codigoacesso: codigoAcesso },
    });
    const txt = await res.text();
    console.log(`[incluir_atendimento] response ${res.status}: ${txt.substring(0, 400)}`);

    if (res.ok) {
      let imoviewAtendId: string | null = null;
      try {
        const parsed = JSON.parse(txt);
        imoviewAtendId = String(parsed?.codigoatendimento ?? parsed?.CodigoAtendimento ?? parsed?.codigoAtendimento ?? parsed?.id ?? parsed?.Id ?? "");
      } catch { /* */ }
      if (!imoviewAtendId) imoviewAtendId = "synced";
      await supabaseAdmin.from("imoview_sync_map").upsert({
        entity_type: "atendimento", local_id: leadId, imoview_id: imoviewAtendId,
        metadata: { codigoUsuario, fallback_used: !imoviewLeadId },
      }, { onConflict: "entity_type,local_id" });
      await supabaseAdmin.from("audit_events").insert({
        user_id: agentLocalId, lead_id: leadId,
        action: "IMOVIEW_ATENDIMENTO_CREATED",
        metadata: { imoview_id: imoviewAtendId, fallback_used: !imoviewLeadId, codigoUsuario },
      });
    } else {
      await supabaseAdmin.from("audit_events").insert({
        user_id: agentLocalId, lead_id: leadId,
        action: "IMOVIEW_ATENDIMENTO_ERROR",
        metadata: { http_status: res.status, body: txt.substring(0, 500) },
      });
    }
  } catch (e) {
    console.error(`[incluir_atendimento] error for lead ${leadId}:`, e instanceof Error ? e.message : e);
  }
}

// ── Main Handler ──────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonRes({ error: "Method not allowed" }, 405);
  }

  try {
    const body = await req.json();

    // ══════════════════════════════════════════════════════════════════════
    // INTERNAL TRIGGER: called by DB trigger with service role key
    // ══════════════════════════════════════════════════════════════════════
    if (body.internal_trigger === true) {
      if (!isServiceRoleCall(req)) {
        return jsonRes({ error: "Unauthorized: internal calls require service role" }, 401);
      }

      const { lead_id } = body;
      if (!lead_id) return jsonRes({ error: "lead_id required for internal trigger" }, 400);

      const supabaseAdmin = getServiceRoleAdmin();

      const { data: settings } = await supabaseAdmin
        .from("integration_imoview_settings")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!settings?.enabled) {
        return jsonRes({ error: "Imoview integration disabled" }, 400);
      }

      const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
      if (!imoviewApiKey) return jsonRes({ error: "IMOVIEW_API_KEY not configured" }, 500);

      // Check if already synced
      const { data: existingSync } = await supabaseAdmin
        .from("imoview_sync_map")
        .select("id")
        .eq("entity_type", "lead")
        .eq("local_id", lead_id)
        .maybeSingle();

      if (existingSync) {
        // Lead já mapeado — ainda assim tenta criar o atendimento (idempotente do outro lado)
        await triggerIncluirAtendimento(lead_id);
        return jsonRes({ success: true, already_synced: true });
      }

      const { data: lead, error: leadError } = await supabaseAdmin
        .from("leads")
        .select("*")
        .eq("id", lead_id)
        .single();

      if (leadError || !lead) return jsonRes({ error: "Lead not found" }, 404);

      // Phone dedup
      const phoneCheck = await isPhoneAlreadySynced(supabaseAdmin, lead.phone);
      if (phoneCheck.synced) {
        await saveSyncMap(supabaseAdmin, "lead", lead.id, phoneCheck.imoviewId ?? "", { phone: lead.phone, duplicate_of: phoneCheck.existingLeadId });
        await triggerIncluirAtendimento(lead.id);
        return jsonRes({ success: true, duplicate: true });
      }

      const fieldMapping = (settings.field_mapping as Record<string, unknown>) ?? {};
      const mapping = fieldMapping as Record<string, string>;
      const sourceMapping = (fieldMapping.source_mapping as Record<string, string>) ?? undefined;

      const logId = await createSyncLog(supabaseAdmin, lead.assigned_to ?? "trigger");

      try {
        const result = await sendLeadToImoview(imoviewApiKey, lead, mapping, sourceMapping, supabaseAdmin);
        const imoviewId = result.ok && typeof result.body === "object" && result.body !== null
          ? String((result.body as Record<string, unknown>).id ?? (result.body as Record<string, unknown>).Id ?? (result.body as Record<string, unknown>).codigo ?? (result.body as Record<string, unknown>).Codigo ?? "")
          : "";
        console.log(`[imoview-sync] IncluirLead response body:`, JSON.stringify(result.body).substring(0, 500), `=> imoviewId="${imoviewId}"`);

        if (logId) {
          await finishSyncLog(supabaseAdmin, logId, {
            status: result.ok ? "success" : "error",
            items_processed: 1,
            items_created: result.ok ? 1 : 0,
            items_errored: result.ok ? 0 : 1,
            error_details: result.ok ? null : [{ lead_id, error: `HTTP ${result.status}` }],
          });
        }

        if (result.ok) {
          await saveSyncMap(supabaseAdmin, "lead", lead.id, imoviewId || "synced", { phone: lead.phone });
          await supabaseAdmin.from("audit_events").insert({
            user_id: lead.assigned_to,
            lead_id: lead.id,
            action: "INTEGRATION_SUCCESS",
            metadata: { integration: "imoview", lead_name: lead.name, imoview_id: imoviewId, trigger: "FIRST_MESSAGE_SENT" },
          });
          console.log(`[imoview-sync] Auto-synced lead ${lead_id} via trigger`);
          await triggerIncluirAtendimento(lead.id);
          return jsonRes({ success: true, lead_id, imoview_id: imoviewId });
        } else {
          return jsonRes({ success: false, error: `HTTP ${result.status}` }, 502);
        }
      } catch (fetchErr: unknown) {
        const msg = fetchErr instanceof Error ? fetchErr.message : "Fetch error";
        if (logId) await finishSyncLog(supabaseAdmin, logId, { status: "error", items_processed: 1, items_errored: 1, error_details: [{ lead_id, error: msg }] });
        return jsonRes({ success: false, error: msg }, 502);
      }
    }

    // ── Standard admin-authenticated modes below ──────────────────────────
    // Also allow service role for batch operations
    let user: { id: string; email?: string };
    let supabaseAdmin: ReturnType<typeof createClient>;

    if (isServiceRoleCall(req)) {
      user = { id: "service-role" };
      supabaseAdmin = getServiceRoleAdmin();
    } else {
      const auth = await authenticateAdmin(req);
      if ("error" in auth) return jsonRes({ error: auth.error }, auth.status);
      user = auth.user;
      supabaseAdmin = auth.supabaseAdmin;
    }

    // ══════════════════════════════════════════════════════════════════════
    // MODE A: test_only – validate connection
    // ══════════════════════════════════════════════════════════════════════
    if (body.test_only === true) {
      const { data: settings } = await supabaseAdmin
        .from("integration_imoview_settings")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!settings?.enabled) {
        return jsonRes({ error: "Integração Imoview não está habilitada" }, 400);
      }

      const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
      if (!imoviewApiKey) {
        return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);
      }

      const logId = await createSyncLog(supabaseAdmin, user.id);

      let testOk = false;
      let testError = "";
      try {
        const testRes = await fetch(`${IMOVIEW_BASE}/Lead/IncluirLead`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
          body: JSON.stringify({ nome_completo: "__TESTE_CONEXAO__" }),
        });
        testOk = testRes.status < 500;
        if (!testOk) testError = `HTTP ${testRes.status}`;
      } catch (fetchErr: unknown) {
        testError = fetchErr instanceof Error ? fetchErr.message : "Connection failed";
      }

      if (logId) {
        await finishSyncLog(supabaseAdmin, logId, {
          status: testOk ? "success" : "error",
          items_processed: 0,
          error_details: testOk ? null : [{ error: testError }],
        });
      }

      if (testOk) {
        return jsonRes({ success: true, message: "Conexão com Imoview verificada com sucesso" });
      }
      return jsonRes({ success: false, error: testError || "Falha na conexão" }, 502);
    }

    // ══════════════════════════════════════════════════════════════════════
    // MODE C: sync_batch – sync all unsynced leads
    // ══════════════════════════════════════════════════════════════════════
    if (body.sync_batch === true) {
      const { data: settings } = await supabaseAdmin
        .from("integration_imoview_settings")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!settings?.enabled) {
        return jsonRes({ error: "Integração Imoview não está habilitada" }, 400);
      }

      const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
      if (!imoviewApiKey) {
        return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);
      }

      const logId = await createSyncLog(supabaseAdmin, user.id);
      const fieldMapping = (settings.field_mapping as Record<string, unknown>) ?? {};
      const mapping = fieldMapping as Record<string, string>;
      const sourceMapping = (fieldMapping.source_mapping as Record<string, string>) ?? undefined;

      // Fetch leads not yet synced (no entry in imoview_sync_map)
      const { data: syncedLeads } = await supabaseAdmin
        .from("imoview_sync_map")
        .select("local_id, metadata")
        .eq("entity_type", "lead");

      const syncedIds = new Set((syncedLeads ?? []).map((s: { local_id: string }) => s.local_id));
      
      // Build set of already-synced phones for dedup
      const syncedPhones = new Set<string>();
      for (const s of syncedLeads ?? []) {
        const meta = (s as { metadata: Record<string, unknown> | null }).metadata;
        const ph = normalizePhone(String(meta?.phone ?? ""));
        if (ph) syncedPhones.add(ph);
      }

      // Only sync leads that have had FIRST_MESSAGE_SENT completed
      const { data: completedFirstMsg } = await supabaseAdmin
        .from("lead_tasks")
        .select("lead_id")
        .eq("task_type", "FIRST_MESSAGE_SENT")
        .eq("status", "done");

      const firstMsgLeadIds = new Set((completedFirstMsg ?? []).map((t: { lead_id: string }) => t.lead_id));

      const { data: leads } = await supabaseAdmin
        .from("leads")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      const unsyncedLeads = (leads ?? []).filter((l: { id: string; phone: string }) =>
        !syncedIds.has(l.id) && firstMsgLeadIds.has(l.id)
      );

      let processed = 0;
      let created = 0;
      let skipped = 0;
      let errored = 0;
      const errors: Array<{ lead_id: string; error: string }> = [];

      for (const lead of unsyncedLeads) {
        processed++;

        // Phone dedup in batch
        const leadPhone = normalizePhone(lead.phone);
        if (leadPhone && syncedPhones.has(leadPhone)) {
          skipped++;
          console.log(`[imoview-sync] Skipping lead ${lead.id} - phone already synced`);
          await saveSyncMap(supabaseAdmin, "lead", lead.id, "dup-phone", { phone: lead.phone, duplicate: true });
          syncedPhones.add(leadPhone); // ensure future leads with same phone also skip
          continue;
        }

        try {
          const result = await sendLeadToImoview(imoviewApiKey, lead, mapping, sourceMapping, supabaseAdmin);

          if (result.ok) {
            created++;
            const imoviewId = typeof result.body === "object" && result.body !== null
              ? String((result.body as Record<string, unknown>).id ?? (result.body as Record<string, unknown>).Id ?? (result.body as Record<string, unknown>).codigo ?? (result.body as Record<string, unknown>).Codigo ?? "")
              : "";

            await saveSyncMap(supabaseAdmin, "lead", lead.id, imoviewId || "synced", { phone: lead.phone });
            if (leadPhone) syncedPhones.add(leadPhone);

            await supabaseAdmin.from("audit_events").insert({
              user_id: user.id,
              lead_id: lead.id,
              action: "INTEGRATION_SUCCESS",
              metadata: { integration: "imoview", lead_name: lead.name, imoview_id: imoviewId },
            });
            await triggerIncluirAtendimento(lead.id);
          } else {
            errored++;
            errors.push({ lead_id: lead.id, error: `HTTP ${result.status}: ${result.rawBody}` });
          }
        } catch (fetchErr: unknown) {
          errored++;
          errors.push({
            lead_id: lead.id,
            error: fetchErr instanceof Error ? fetchErr.message : "Fetch error",
          });
        }
      }

      if (logId) {
        await finishSyncLog(supabaseAdmin, logId, {
          status: errored === processed && processed > 0 ? "error" : "success",
          items_processed: processed,
          items_created: created,
          items_errored: errored,
          error_details: errors.length > 0 ? errors : null,
        });
      }

      await supabaseAdmin.from("audit_events").insert({
        user_id: user.id,
        action: "INTEGRATION_BATCH_SYNC",
        metadata: { integration: "imoview", processed, created, skipped, errored },
      });

      return jsonRes({ success: true, processed, created, skipped, errored, errors: errors.slice(0, 10) });
    }

    // ══════════════════════════════════════════════════════════════════════
    // MODE B: lead_id – sync single lead
    // ══════════════════════════════════════════════════════════════════════
    const { lead_id } = body;
    if (!lead_id) {
      return jsonRes({ error: "lead_id é obrigatório (ou use test_only/sync_batch)" }, 400);
    }

    const { data: settings } = await supabaseAdmin
      .from("integration_imoview_settings")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (!settings?.enabled) {
      return jsonRes({ error: "Integração Imoview não está habilitada" }, 400);
    }

    const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
    if (!imoviewApiKey) {
      return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);
    }

    const { data: lead, error: leadError } = await supabaseAdmin
      .from("leads")
      .select("*")
      .eq("id", lead_id)
      .single();

    if (leadError || !lead) {
      return jsonRes({ error: "Lead não encontrado" }, 404);
    }

    // Phone dedup check
    const phoneCheck = await isPhoneAlreadySynced(supabaseAdmin, lead.phone);
    if (phoneCheck.synced) {
      console.log(`[imoview-sync] Lead ${lead_id} phone already synced (existing: ${phoneCheck.existingLeadId})`);
      // Save mapping pointing to existing imoview lead
      await saveSyncMap(supabaseAdmin, "lead", lead.id, phoneCheck.imoviewId ?? "", { phone: lead.phone, duplicate_of: phoneCheck.existingLeadId });
      await triggerIncluirAtendimento(lead.id);
      return jsonRes({
        success: true,
        lead_id,
        imoview_id: phoneCheck.imoviewId,
        duplicate: true,
        message: "Lead já existe no Imoview (mesmo telefone). Mapeamento criado sem reenvio.",
      });
    }

    const logId = await createSyncLog(supabaseAdmin, user.id);
    const fieldMapping2 = (settings.field_mapping as Record<string, unknown>) ?? {};
    const mapping = fieldMapping2 as Record<string, string>;
    const sourceMapping2 = (fieldMapping2.source_mapping as Record<string, string>) ?? undefined;

    let imoviewSuccess = false;
    let imoviewError = "";
    let imoviewId = "";

    try {
      const result = await sendLeadToImoview(imoviewApiKey, lead, mapping, sourceMapping2, supabaseAdmin);
      if (result.ok) {
        imoviewSuccess = true;
        imoviewId = typeof result.body === "object" && result.body !== null
          ? String((result.body as Record<string, unknown>).id ?? (result.body as Record<string, unknown>).Id ?? (result.body as Record<string, unknown>).codigo ?? (result.body as Record<string, unknown>).Codigo ?? "")
          : "";
      } else {
        imoviewError = `HTTP ${result.status}: ${result.rawBody}`;
      }
    } catch (fetchErr: unknown) {
      imoviewError = fetchErr instanceof Error ? fetchErr.message : "Fetch error";
    }

    if (logId) {
      await finishSyncLog(supabaseAdmin, logId, {
        status: imoviewSuccess ? "success" : "error",
        items_processed: 1,
        items_created: imoviewSuccess ? 1 : 0,
        items_errored: imoviewSuccess ? 0 : 1,
        error_details: imoviewSuccess ? null : [{ lead_id, error: imoviewError }],
      });
    }

    if (imoviewSuccess) {
      await saveSyncMap(supabaseAdmin, "lead", lead.id, imoviewId || "synced", { phone: lead.phone });

      await supabaseAdmin.from("audit_events").insert({
        user_id: user.id,
        lead_id: lead.id,
        action: "INTEGRATION_SUCCESS",
        metadata: { integration: "imoview", lead_name: lead.name, imoview_id: imoviewId },
      });

      await triggerIncluirAtendimento(lead.id);
      return jsonRes({ success: true, lead_id, imoview_id: imoviewId });
    } else {
      await Promise.all([
        supabaseAdmin.from("audit_events").insert({
          user_id: user.id,
          lead_id: lead.id,
          action: "INTEGRATION_ERROR",
          metadata: { integration: "imoview", error: imoviewError, lead_name: lead.name },
        }),
        supabaseAdmin.from("integration_jobs").insert({
          type: "imoview_sync",
          payload: { lead_id, triggered_by: user.id },
          status: "pending",
          attempts: 0,
          last_error: imoviewError,
          next_retry_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        }),
      ]);

      return jsonRes({ success: false, error: imoviewError, retry_scheduled: true }, 502);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[imoview-sync] error:", message);
    return jsonRes({ error: message }, 500);
  }
});
