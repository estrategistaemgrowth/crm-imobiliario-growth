import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { crypto as stdCrypto } from "https://deno.land/std@0.224.0/crypto/mod.ts";

async function md5Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await stdCrypto.subtle.digest("MD5", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

let cachedAuth: { code: string; userId?: number; expiresAt: number } | null = null;
async function getCodigoAcesso(imoviewApiKey: string): Promise<{ code: string | null; userId?: number }> {
  const now = Date.now();
  if (cachedAuth && now < cachedAuth.expiresAt && cachedAuth.code) {
    return { code: cachedAuth.code, userId: cachedAuth.userId };
  }
  const email = Deno.env.get("IMOVIEW_USER_EMAIL");
  const password = Deno.env.get("IMOVIEW_USER_PASSWORD");
  if (!email || !password) return { code: null };
  const md5Hash = await md5Hex(password);
  const url = `https://api.imoview.com.br/Usuario/App_ValidarAcesso?email=${encodeURIComponent(email)}&senha=${encodeURIComponent(md5Hash)}`;
  const res = await fetch(url, { headers: { chave: imoviewApiKey } });
  if (!res.ok) { await res.text(); return { code: null }; }
  const parsed = await res.json().catch(() => ({} as Record<string, unknown>));
  const code = String((parsed as any).codigoacesso ?? (parsed as any).CodigoAcesso ?? "");
  const userId = Number((parsed as any).codigousuario ?? (parsed as any).CodigoUsuario ?? 0);
  if (code) cachedAuth = { code, userId: userId || undefined, expiresAt: now + 10 * 60 * 1000 };
  return { code: code || null, userId: userId || undefined };
}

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

// Normaliza telefone para várias variantes de busca (BR)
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

// Busca o codigocliente do lead no Imoview via App_PesquisarCliente (por telefone)
async function lookupCodigoClienteByPhone(
  imoviewApiKey: string,
  codigoAcesso: string,
  appUserId: number | undefined,
  phone: string,
): Promise<{ codigocliente: string | null; raw?: unknown }> {
  const variants = buildPhoneVariants(phone);
  if (variants.length === 0) return { codigocliente: null };
  const headers: Record<string, string> = { chave: imoviewApiKey, codigoacesso: codigoAcesso };

  for (const variant of variants) {
    const params = new URLSearchParams();
    params.set("texto", variant);
    if (appUserId) params.set("codigoUsuario", String(appUserId));
    const url = `${IMOVIEW_BASE}/Cliente/App_PesquisarCliente?${params.toString()}`;
    const res = await fetchWithTimeout(url, { headers });
    if (!res.ok) { await res.text(); continue; }
    const data: any = await res.json().catch(() => null);
    if (!data) continue;
    const list: any[] = Array.isArray(data)
      ? data
      : (data.clientes ?? data.Clientes ?? data.itens ?? data.Itens ?? data.data ?? []);
    if (Array.isArray(list) && list.length > 0) {
      const last8 = variant.slice(-8);
      const exact = list.find((c) => {
        const tel = String(c.telefone ?? c.Telefone ?? c.celular ?? c.Celular ?? "").replace(/\D/g, "");
        return tel.endsWith(last8);
      });
      const chosen = exact ?? list[0];
      const codigo = String(
        chosen?.codigocliente ?? chosen?.CodigoCliente ?? chosen?.codigoCliente ?? chosen?.codigo ?? chosen?.Codigo ?? ""
      );
      if (codigo && /^\d+$/.test(codigo)) {
        return { codigocliente: codigo, raw: chosen };
      }
    }
  }
  return { codigocliente: null };
}

function getServiceRoleAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

function isServiceRoleCall(req: Request): boolean {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return false;
  const token = authHeader.replace("Bearer ", "");
  return token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
}

async function authenticateUser(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.replace("Bearer ", "");
  const anonClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
  );
  const { data: { user }, error } = await anonClient.auth.getUser(token);
  if (error || !user) return null;
  return { id: user.id, email: user.email ?? "" };
}

// Resolve Imoview unidade (locação=8129 vs venda=8897) and finalidade (1 vs 2)
async function resolveUnidade(
  supabaseAdmin: ReturnType<typeof createClient>,
  lead: Record<string, unknown>,
): Promise<{ finalidade: number; codigounidade: number }> {
  let isRental = String(lead.lead_category ?? "").toLowerCase() === "locacao";
  if (!isRental && lead.property_code) {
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
  return {
    finalidade: isRental ? 1 : 2,
    codigounidade: isRental ? 8129 : 8897,
  };
}

// Map Pulse status to Imoview status code
function mapStatusToImoview(status: string): number | null {
  const map: Record<string, number> = {
    novo: 1,           // Novo
    em_atendimento: 2,  // Em atendimento
    qualificado: 3,     // Qualificado
    visita: 4,          // Visita agendada
    proposta: 5,        // Proposta
    fechado: 6,         // Fechado
    perdido: 7,         // Perdido
  };
  return map[status] ?? null;
}

// Mapeia source do Pulse → midiacodigo numérico do Imoview (planilha oficial)
const MIDIA_OUTROS = 38;
function mapSourceToMidiaCodigo(source: string): number {
  const s = (source || "").toLowerCase().trim();
  if (!s) return MIDIA_OUTROS;
  if (s === "whatsapp" || s === "whatsapp_ads") return 37; // Plantão Celular
  if (s === "meta_ads" || s === "facebook_ads" || s === "instagram_ads") return 33; // Meta ADS
  if (s === "facebook") return 2;
  if (s === "instagram") return 29;
  if (s === "google_ads" || s.includes("google")) return 34; // Google ADS
  if (s === "landing_page" || s.includes("landing")) return 32;
  if (s === "website_form" || s === "site" || s.includes("site")) return 11; // Site da imobiliária
  if (s === "imovelweb" || s === "imovel_web" || s.includes("imovelweb") || s.includes("imóvel web")) return 3;
  if (s === "email" || s === "e-mail") return 15;
  if (s === "trafego_pago" || s.includes("tráfego")) return 21;
  if (s === "manual" || s === "indicacao" || s === "indicação") return 4;
  return MIDIA_OUTROS;
}

// Mapeia tipo de imóvel (string) → tipocodigo numérico do Imoview (planilha tipo_codigo.xls)
const TIPO_NAO_INFORMADO = 27;
const TIPO_IMOVEL_MAP: Record<string, number> = {
  "andar corrido": 9,
  "apartamento": 2,
  "area": 22, "área": 22,
  "area privativa": 17, "área privativa": 17,
  "box": 29,
  "casa": 1,
  "casa comercial": 21,
  "chacara": 16, "chácara": 16,
  "cobertura": 18,
  "comercial": 19,
  "conjunto comercial": 26,
  "deposito": 32, "depósito": 32,
  "fazenda": 14,
  "flat": 12,
  "galpao": 11, "galpão": 11,
  "garagem": 7,
  "geminado": 31,
  "kitnet": 10, "kitchenette": 10, "quitinete": 10,
  "loft": 24,
  "loja": 5,
  "lote": 3, "terreno em condominio": 4, "lote em condominio": 4, "lote em condomínio": 4,
  "predio": 8, "prédio": 8,
  "predio comercial": 30, "prédio comercial": 30,
  "sala": 6,
  "sala comercial": 23,
  "sala/conjunto": 25, "sala conjunto": 25,
  "salao": 13, "salão": 13,
  "sitio": 15, "sítio": 15,
  "sobrado": 28,
  "terreno": 20,
};
function mapPropertyTypeToTipoCodigo(t?: string | null): number {
  const k = (t || "").toLowerCase().trim();
  if (!k) return TIPO_NAO_INFORMADO;
  if (TIPO_IMOVEL_MAP[k] != null) return TIPO_IMOVEL_MAP[k];
  // tenta match parcial
  for (const [name, code] of Object.entries(TIPO_IMOVEL_MAP)) {
    if (k.includes(name) || name.includes(k)) return code;
  }
  return TIPO_NAO_INFORMADO;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonRes({ error: "Method not allowed" }, 405);
  }

  try {
    let userId: string;

    // Accept service role (DB trigger) or authenticated user
    if (isServiceRoleCall(req)) {
      userId = "service-role";
    } else {
      const user = await authenticateUser(req);
      if (!user) return jsonRes({ error: "Unauthorized" }, 401);
      userId = user.id;
    }

    const supabaseAdmin = getServiceRoleAdmin();
    const body = await req.json();
    const { action, lead_id } = body;

    if (!action || !lead_id) {
      return jsonRes({ error: "action and lead_id are required" }, 400);
    }

    const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
    if (!imoviewApiKey) {
      return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);
    }

    // Check if Imoview integration is enabled
    const { data: settings } = await supabaseAdmin
      .from("integration_imoview_settings")
      .select("enabled")
      .limit(1)
      .maybeSingle();

    if (!settings?.enabled) {
      return jsonRes({ success: true, skipped: true, reason: "Imoview integration disabled" });
    }

    // Get the Imoview lead ID from sync map
    const { data: syncMap } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("imoview_id")
      .eq("entity_type", "lead")
      .eq("local_id", lead_id)
      .maybeSingle();

    const isPlaceholder = !syncMap?.imoview_id || syncMap.imoview_id === "synced" || syncMap.imoview_id === "dup-phone";
    if (isPlaceholder && action !== "incluir_atendimento") {
      console.log(`[imoview-sync-lead-update] Lead ${lead_id} not synced to Imoview yet, skipping`);
      return jsonRes({ success: true, skipped: true, reason: "Lead not synced to Imoview" });
    }

    let imoviewLeadId = syncMap?.imoview_id ?? null;

    

    // Fetch current lead data
    const { data: lead, error: leadError } = await supabaseAdmin
      .from("leads")
      .select("*")
      .eq("id", lead_id)
      .single();

    if (leadError || !lead) {
      return jsonRes({ error: "Lead not found" }, 404);
    }

    // Resolve unidade Imoview (locação vs venda) — sent in todas as requisições
    const { finalidade, codigounidade } = await resolveUnidade(supabaseAdmin, lead as Record<string, unknown>);
    console.log(`[imoview-sync-lead-update] Unidade resolvida: finalidade=${finalidade} codigounidade=${codigounidade}`);

    const results: Array<{ action: string; success: boolean; detail?: unknown }> = [];

    // ═══════════════════════════════════════════════════════════
    // ACTION: update_status — Update lead status in Imoview
    // ═══════════════════════════════════════════════════════════
    if (action === "update_status" || action === "full_sync") {
      const imoviewStatus = mapStatusToImoview(lead.status);
      if (imoviewStatus) {
        try {
          const payload = {
            id: Number(imoviewLeadId),
            codigoSituacao: imoviewStatus,
            finalidade,
            codigounidade,
          };
          console.log("[imoview-sync-lead-update] Updating status:", JSON.stringify(payload));

          const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/AtualizarLead`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
            body: JSON.stringify(payload),
          });
          const resText = await res.text();
          console.log("[imoview-sync-lead-update] Status response:", res.status, resText);
          results.push({ action: "update_status", success: res.ok, detail: resText });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Unknown error";
          results.push({ action: "update_status", success: false, detail: msg });
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: update_notes — Send notes/observations to Imoview
    // ═══════════════════════════════════════════════════════════
    if (action === "update_notes" || action === "full_sync") {
      const notesText = body.notes ?? lead.notes;
      if (notesText) {
        try {
          // Build comprehensive notes with qualification data
          const parts: string[] = [];
          if (lead.price_range) parts.push(`Faixa de preço: ${lead.price_range}`);
          if (lead.region) parts.push(`Região: ${lead.region}`);
          if (lead.objection) parts.push(`Objeção: ${lead.objection}`);
          if (notesText) parts.push(`Observações: ${notesText}`);
          parts.push(`Atualizado via Pulse em ${new Date().toLocaleString("pt-BR")}`);

          const payload = {
            id: Number(imoviewLeadId),
            anotacoes: parts.join(" | "),
            finalidade,
            codigounidade,
          };
          console.log("[imoview-sync-lead-update] Updating notes");

          const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/AtualizarLead`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
            body: JSON.stringify(payload),
          });
          const resText = await res.text();
          console.log("[imoview-sync-lead-update] Notes response:", res.status, resText);
          results.push({ action: "update_notes", success: res.ok, detail: resText });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Unknown error";
          results.push({ action: "update_notes", success: false, detail: msg });
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: update_contact — Sync contact info changes
    // ═══════════════════════════════════════════════════════════
    if (action === "update_contact" || action === "full_sync") {
      try {
        const payload: Record<string, unknown> = {
          id: Number(imoviewLeadId),
          finalidade,
          codigounidade,
        };
        if (lead.phone) payload.telefone = lead.phone;
        if (lead.email) payload.email = lead.email;
        if (lead.name) payload.nome = lead.name;

        console.log("[imoview-sync-lead-update] Updating contact:", JSON.stringify(payload));

        const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/AtualizarLead`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
          body: JSON.stringify(payload),
        });
        const resText = await res.text();
        console.log("[imoview-sync-lead-update] Contact response:", res.status, resText);
        results.push({ action: "update_contact", success: res.ok, detail: resText });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        results.push({ action: "update_contact", success: false, detail: msg });
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: update_agent — Update assigned agent in Imoview
    // ═══════════════════════════════════════════════════════════
    if (action === "update_agent" || action === "full_sync") {
      const agentId = body.new_agent_id ?? lead.assigned_to;
      if (agentId) {
        // Use agent email instead of codigousuario
        const { data: agentProfile } = await supabaseAdmin
          .from("profiles")
          .select("email, name")
          .eq("id", agentId)
          .maybeSingle();

        if (agentProfile?.email) {
          try {
            const payload = {
              id: Number(imoviewLeadId),
              emailusuario: agentProfile.email,
              finalidade,
              codigounidade,
            };
            console.log("[imoview-sync-lead-update] Updating agent by email:", JSON.stringify(payload));

            const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/AtualizarLead`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
              body: JSON.stringify(payload),
            });
            const resText = await res.text();
            console.log("[imoview-sync-lead-update] Agent response:", res.status, resText);
            results.push({ action: "update_agent", success: res.ok, detail: resText });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Unknown error";
            results.push({ action: "update_agent", success: false, detail: msg });
          }
        } else {
          console.log(`[imoview-sync-lead-update] Agent ${agentId} has no email in profiles, skipping`);
          results.push({ action: "update_agent", success: false, detail: "Agent has no email in profiles" });
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: update_property — Update property code in Imoview
    // ═══════════════════════════════════════════════════════════
    if (action === "update_property" || action === "full_sync") {
      const propertyCode = body.property_code ?? lead.property_code;
      if (propertyCode) {
        try {
          const payload = {
            id: Number(imoviewLeadId),
            codigoimovel: propertyCode,
            finalidade,
            codigounidade,
          };
          console.log("[imoview-sync-lead-update] Updating property:", JSON.stringify(payload));

          const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Lead/AtualizarLead`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
            body: JSON.stringify(payload),
          });
          const resText = await res.text();
          console.log("[imoview-sync-lead-update] Property response:", res.status, resText);
          results.push({ action: "update_property", success: res.ok, detail: resText });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Unknown error";
          results.push({ action: "update_property", success: false, detail: msg });
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: sync_visit — Create visit in Imoview agenda
    // ═══════════════════════════════════════════════════════════
    if (action === "sync_visit") {
      const { visit_date, visit_time, property_code, visit_notes } = body;
      
      // Get agent's imoview code
      const { data: agentMap } = await supabaseAdmin
        .from("imoview_sync_map")
        .select("imoview_id")
        .eq("entity_type", "agent")
        .eq("local_id", lead.assigned_to ?? userId)
        .maybeSingle();

      const codigoUsuario = agentMap?.imoview_id ?? "";

      const startDt = visit_date && visit_time
        ? `${visit_date} ${visit_time}:00`
        : new Date().toISOString().replace("T", " ").substring(0, 19);
      
      const startDate = new Date(`${visit_date}T${visit_time || "10:00"}`);
      const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
      const endDt = endDate.toISOString().replace("T", " ").substring(0, 19);

      try {
        const payload = {
          titulo: `Visita — ${lead.name}${property_code ? ` — Imóvel ${property_code}` : ""}`,
          codigoTipo: 4,
          dataHoraInicio: startDt,
          dataHoraFim: endDt,
          textoNota: visit_notes || `Visita agendada via Pulse para ${lead.name}`,
          codigoUsuario: codigoUsuario ? Number(codigoUsuario) : undefined,
          codigoImovel: property_code || undefined,
          finalidade,
          codigounidade,
        };

        console.log("[imoview-sync-lead-update] Creating visit:", JSON.stringify(payload));

        const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Agenda/IncluirAtividade`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
          body: JSON.stringify(payload),
        });
        const resText = await res.text();
        console.log("[imoview-sync-lead-update] Visit response:", res.status, resText);
        results.push({ action: "sync_visit", success: res.ok, detail: resText });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        results.push({ action: "sync_visit", success: false, detail: msg });
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: atendimento_interacao — Incluir interação no atendimento
    // POST /Atendimento/App_IncluirInteracao
    // ═══════════════════════════════════════════════════════════
    if (action === "atendimento_interacao") {
      const { texto, tipo_interacao } = body;
      try {
        const payload: Record<string, unknown> = {
          codigoAtendimento: Number(imoviewLeadId),
          textoInteracao: texto || `Interação registrada via Pulse em ${new Date().toLocaleString("pt-BR")}`,
          codigounidade,
        };
        if (tipo_interacao) payload.codigoTipoInteracao = tipo_interacao;

        console.log("[imoview-sync-lead-update] IncluirInteracao:", JSON.stringify(payload));

        const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Atendimento/App_IncluirInteracao`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
          body: JSON.stringify(payload),
        });
        const resText = await res.text();
        console.log("[imoview-sync-lead-update] IncluirInteracao response:", res.status, resText);
        results.push({ action: "atendimento_interacao", success: res.ok, detail: resText });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        results.push({ action: "atendimento_interacao", success: false, detail: msg });
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: atendimento_atividade — Incluir atividade no atendimento
    // POST /Atendimento/App_IncluirAtividade
    // ═══════════════════════════════════════════════════════════
    if (action === "atendimento_atividade") {
      const { titulo, descricao, data_atividade, hora_atividade, tipo_atividade } = body;

      const startDt = data_atividade && hora_atividade
        ? `${data_atividade} ${hora_atividade}:00`
        : new Date().toISOString().replace("T", " ").substring(0, 19);

      try {
        const payload: Record<string, unknown> = {
          codigoAtendimento: Number(imoviewLeadId),
          titulo: titulo || `Atividade — ${lead.name}`,
          descricao: descricao || "",
          dataHoraInicio: startDt,
          codigounidade,
        };
        if (tipo_atividade) payload.codigoTipo = tipo_atividade;

        // Add agent email
        const agentId = lead.assigned_to;
        if (agentId) {
          const { data: agentProfile } = await supabaseAdmin
            .from("profiles")
            .select("email")
            .eq("id", agentId)
            .maybeSingle();
          if (agentProfile?.email) payload.emailusuario = agentProfile.email;
        }

        console.log("[imoview-sync-lead-update] App_IncluirAtividade:", JSON.stringify(payload));

        const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Atendimento/App_IncluirAtividade`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
          body: JSON.stringify(payload),
        });
        const resText = await res.text();
        console.log("[imoview-sync-lead-update] App_IncluirAtividade response:", res.status, resText);
        results.push({ action: "atendimento_atividade", success: res.ok, detail: resText });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        results.push({ action: "atendimento_atividade", success: false, detail: msg });
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: atendimento_alterar_corretor — Alterar corretor no atendimento
    // POST /Atendimento/App_AlterarCorretor
    // ═══════════════════════════════════════════════════════════
    if (action === "atendimento_alterar_corretor") {
      const agentId = body.new_agent_id ?? lead.assigned_to;
      if (agentId) {
        const { data: agentProfile } = await supabaseAdmin
          .from("profiles")
          .select("email, name")
          .eq("id", agentId)
          .maybeSingle();

        if (agentProfile?.email) {
          try {
            const payload = {
              codigoAtendimento: Number(imoviewLeadId),
              emailusuario: agentProfile.email,
              codigounidade,
            };

            console.log("[imoview-sync-lead-update] App_AlterarCorretor:", JSON.stringify(payload));

            const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Atendimento/App_AlterarCorretor`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
              body: JSON.stringify(payload),
            });
            const resText = await res.text();
            console.log("[imoview-sync-lead-update] App_AlterarCorretor response:", res.status, resText);
            results.push({ action: "atendimento_alterar_corretor", success: res.ok, detail: resText });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Unknown error";
            results.push({ action: "atendimento_alterar_corretor", success: false, detail: msg });
          }
        } else {
          results.push({ action: "atendimento_alterar_corretor", success: false, detail: "Agent has no email" });
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: atendimento_alterar_mql — Alterar MQL no atendimento
    // POST /Atendimento/App_AlterarMQL
    // ═══════════════════════════════════════════════════════════
    if (action === "atendimento_alterar_mql") {
      const { mql_status } = body;
      try {
        const payload = {
          codigoAtendimento: Number(imoviewLeadId),
          mql: mql_status ?? true,
          codigounidade,
        };

        console.log("[imoview-sync-lead-update] App_AlterarMQL:", JSON.stringify(payload));

        const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Atendimento/App_AlterarMQL`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
          body: JSON.stringify(payload),
        });
        const resText = await res.text();
        console.log("[imoview-sync-lead-update] App_AlterarMQL response:", res.status, resText);
        results.push({ action: "atendimento_alterar_mql", success: res.ok, detail: resText });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        results.push({ action: "atendimento_alterar_mql", success: false, detail: msg });
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: atendimento_transferir — Transferir corretor no atendimento
    // POST /Atendimento/App_Transferir
    // ═══════════════════════════════════════════════════════════
    if (action === "atendimento_transferir") {
      const newAgentId = body.new_agent_id;
      if (newAgentId) {
        const { data: agentProfile } = await supabaseAdmin
          .from("profiles")
          .select("email, name")
          .eq("id", newAgentId)
          .maybeSingle();

        if (agentProfile?.email) {
          try {
            const payload: Record<string, unknown> = {
              codigoAtendimento: Number(imoviewLeadId),
              emailusuarioDestino: agentProfile.email,
              codigounidade,
            };
            if (body.motivo) payload.motivo = body.motivo;

            console.log("[imoview-sync-lead-update] App_Transferir:", JSON.stringify(payload));

            const res = await fetchWithTimeout(`${IMOVIEW_BASE}/Atendimento/App_Transferir`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
              body: JSON.stringify(payload),
            });
            const resText = await res.text();
            console.log("[imoview-sync-lead-update] App_Transferir response:", res.status, resText);
            results.push({ action: "atendimento_transferir", success: res.ok, detail: resText });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Unknown error";
            results.push({ action: "atendimento_transferir", success: false, detail: msg });
          }
        } else {
          results.push({ action: "atendimento_transferir", success: false, detail: "Destination agent has no email" });
        }
      } else {
        results.push({ action: "atendimento_transferir", success: false, detail: "new_agent_id is required" });
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: agendar_visita_imovel — Agendar visita ao imóvel no atendimento
    // POST /Atendimento/App_IncluirImovelAgendamentoVisita (query params)
    // ═══════════════════════════════════════════════════════════
    if (action === "agendar_visita_imovel" || action === "sync_visit") {
      const { visit_date, visit_time, property_code } = body;
      const propertyCode = property_code ?? lead.property_code;

      if (!propertyCode) {
        results.push({ action: "agendar_visita_imovel", success: false, detail: "property_code obrigatório" });
      } else {
        // Resolve dataHoraAgendamento no formato dd/mm/yyyy hh:mm
        let dt: Date;
        if (visit_date && visit_time) {
          dt = new Date(`${visit_date}T${visit_time}`);
        } else if (visit_date) {
          dt = new Date(visit_date);
        } else {
          dt = new Date();
        }
        const pad = (n: number) => String(n).padStart(2, "0");
        const dataHoraAgendamento = `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;

        // codigoUsuario (App_ValidarAcesso)
        const { userId: codigoUsuario } = await getCodigoAcesso(imoviewApiKey);

        // codigoCorretor (mapeamento do agente em imoview_sync_map)
        const agentLocalId = lead.assigned_to ?? userId;
        const { data: agentMap } = await supabaseAdmin
          .from("imoview_sync_map")
          .select("imoview_id")
          .eq("entity_type", "agent")
          .eq("local_id", agentLocalId)
          .maybeSingle();
        const codigoCorretor = agentMap?.imoview_id ? Number(agentMap.imoview_id) : null;

        if (!codigoUsuario) {
          results.push({ action: "agendar_visita_imovel", success: false, detail: "Não foi possível obter codigoUsuario (App_ValidarAcesso)" });
        } else if (!codigoCorretor) {
          results.push({ action: "agendar_visita_imovel", success: false, detail: "Corretor não tem codigousuario mapeado no Imoview" });
        } else {
          try {
            const params = new URLSearchParams({
              codigoUsuario: String(codigoUsuario),
              codigoAtendimento: String(imoviewLeadId),
              codigoImovel: String(propertyCode),
              dataHoraAgendamento,
              codigoCorretor: String(codigoCorretor),
            });
            const url = `${IMOVIEW_BASE}/Atendimento/App_IncluirImovelAgendamentoVisita?${params.toString()}`;
            console.log("[imoview-sync-lead-update] App_IncluirImovelAgendamentoVisita:", url);

            const res = await fetchWithTimeout(url, {
              method: "POST",
              headers: { "chave": imoviewApiKey },
            });
            const resText = await res.text();
            console.log("[imoview-sync-lead-update] App_IncluirImovelAgendamentoVisita response:", res.status, resText);
            results.push({ action: "agendar_visita_imovel", success: res.ok, detail: resText });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Unknown error";
            results.push({ action: "agendar_visita_imovel", success: false, detail: msg });
          }
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // ACTION: incluir_atendimento — Criar atendimento no Imoview
    // POST /Atendimento/App_IncluirAtendimento
    // ═══════════════════════════════════════════════════════════
    if (action === "incluir_atendimento") {
      // Idempotência: se já existe atendimento mapeado, pula
      const { data: existing } = await supabaseAdmin
        .from("imoview_sync_map")
        .select("imoview_id")
        .eq("entity_type", "atendimento")
        .eq("local_id", lead_id)
        .maybeSingle();
      if (existing?.imoview_id) {
        results.push({ action: "incluir_atendimento", success: true, detail: { skipped: true, reason: "already_registered", imoview_id: existing.imoview_id } });
      } else {
        // codigoUsuario do corretor responsável
        const agentLocalId = lead.assigned_to ?? userId;
        const { data: agentMap } = await supabaseAdmin
          .from("imoview_sync_map")
          .select("imoview_id")
          .eq("entity_type", "agent")
          .eq("local_id", agentLocalId)
          .maybeSingle();
        const codigoUsuario = agentMap?.imoview_id ? Number(agentMap.imoview_id) : null;

        if (!codigoUsuario) {
          await supabaseAdmin.from("audit_events").insert({
            user_id: userId, lead_id,
            action: "IMOVIEW_ATENDIMENTO_AGENT_UNMAPPED",
            metadata: { agent_local_id: agentLocalId },
          });
          results.push({ action: "incluir_atendimento", success: false, detail: "Corretor sem codigousuario mapeado no Imoview" });
        } else {
          // Autenticação App_
          const { code: codigoAcesso, userId: appUserId } = await getCodigoAcesso(imoviewApiKey);
          if (!codigoAcesso) {
            results.push({ action: "incluir_atendimento", success: false, detail: "Falha em App_ValidarAcesso" });
          } else {
            // Tentar resolver codigocliente (= leadcodigo) via App_PesquisarCliente quando o sync_map estiver com placeholder.
            // Se não encontrar, seguimos sem leadcodigo e enviamos os dados do lead (nome/telefone/email).
            const needsLookup = !imoviewLeadId || imoviewLeadId === "synced" || imoviewLeadId === "dup-phone" || !/^\d+$/.test(String(imoviewLeadId));
            if (needsLookup) {
              const phone = String(lead.phone ?? "");
              if (phone) {
                const { codigocliente } = await lookupCodigoClienteByPhone(imoviewApiKey, codigoAcesso, appUserId, phone);
                if (codigocliente) {
                  imoviewLeadId = codigocliente;
                  await supabaseAdmin.from("imoview_sync_map").upsert({
                    entity_type: "lead",
                    local_id: lead_id,
                    imoview_id: codigocliente,
                  }, { onConflict: "entity_type,local_id" });
                  console.log(`[imoview-sync-lead-update] codigocliente resolvido via PesquisarCliente: ${codigocliente}`);
                } else {
                  console.log(`[imoview-sync-lead-update] codigocliente não encontrado — seguindo com dados do lead`);
                  imoviewLeadId = null;
                }
              } else {
                imoviewLeadId = null;
              }
            }

            // Sempre prossegue: com leadcodigo (se existir) OU com leadnome/leadtelefone/leademail
            {
              // Primeira mensagem inbound do lead
              const { data: firstMsg } = await supabaseAdmin
                .from("whatsapp_messages")
                .select("content")
                .eq("lead_id", lead_id)
                .eq("direction", "inbound")
                .order("created_at", { ascending: true })
                .limit(1)
                .maybeSingle();
              const interacaoinicial = (firstMsg?.content ?? lead.notes ?? "").toString().slice(0, 1000);

              const midiacodigo = mapSourceToMidiaCodigo(String(lead.source ?? ""));
              const tipocodigo = mapPropertyTypeToTipoCodigo((lead as any).property_type ?? (lead as any).tipo_imovel ?? null);

              const jsonAtendimento: Record<string, unknown> = {
                unidadecodigo: codigounidade,
                finalidadecodigo: finalidade,
                tipocodigo,
                midiacodigo,
              };
              if (imoviewLeadId && /^\d+$/.test(String(imoviewLeadId))) {
                jsonAtendimento.leadcodigo = Number(imoviewLeadId);
              } else {
                // Sem código no Imoview — incluir dados do lead para criar/associar
                if (lead.name) jsonAtendimento.leadnome = String(lead.name);
                if (lead.phone) jsonAtendimento.leadtelefone = String(lead.phone);
                if (lead.email) jsonAtendimento.leademail = String(lead.email);
              }
              if (interacaoinicial) jsonAtendimento.interacaoinicial = interacaoinicial;
              if (lead.property_code) jsonAtendimento.imovelcodigo = String(lead.property_code);
              if ((lead as any).utm_campaign) jsonAtendimento.campanha = String((lead as any).utm_campaign);

            try {
              const params = new URLSearchParams({
                codigoUsuario: String(codigoUsuario),
                jsonAtendimento: JSON.stringify(jsonAtendimento),
              });
              const url = `${IMOVIEW_BASE}/Atendimento/App_IncluirAtendimento?${params.toString()}`;
              console.log("[imoview-sync-lead-update] App_IncluirAtendimento payload:", JSON.stringify(jsonAtendimento), "codigoUsuario=", codigoUsuario);

              const res = await fetchWithTimeout(url, {
                method: "POST",
                headers: { "chave": imoviewApiKey, "codigoacesso": codigoAcesso },
              });
              const resText = await res.text();
              console.log("[imoview-sync-lead-update] App_IncluirAtendimento response:", res.status, resText);

              // Tentar extrair imoview_id do retorno e gravar no sync_map
              if (res.ok) {
                let imoviewAtendId: string | null = null;
                try {
                  const parsed = JSON.parse(resText);
                  imoviewAtendId = String(
                    parsed?.codigoatendimento ?? parsed?.CodigoAtendimento ?? parsed?.codigoAtendimento ?? parsed?.id ?? parsed?.Id ?? ""
                  );
                } catch { /* não-JSON */ }
                if (!imoviewAtendId) imoviewAtendId = "synced";
                await supabaseAdmin.from("imoview_sync_map").upsert({
                  entity_type: "atendimento",
                  local_id: lead_id,
                  imoview_id: imoviewAtendId,
                }, { onConflict: "entity_type,local_id" });
              }
              results.push({ action: "incluir_atendimento", success: res.ok, detail: resText });
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : "Unknown error";
              results.push({ action: "incluir_atendimento", success: false, detail: msg });
            }
            } // fecha if (imoviewLeadId numérico válido)
          } // fecha else de !codigoAcesso
        } // fecha else de !codigoUsuario
      } // fecha else de existing já registrado
    } // fecha if (action === "incluir_atendimento")

    // Audit event
    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      lead_id,
      action: "IMOVIEW_LEAD_UPDATED",
      metadata: { sync_action: action, results },
    });


    return jsonRes({ success: true, results });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[imoview-sync-lead-update] error:", message);
    return jsonRes({ error: message }, 500);
  }
});
