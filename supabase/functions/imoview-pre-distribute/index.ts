// Imoview pre-distribution lookup
// Recebe { lead_id, phone } e, se a integração estiver habilitada,
// consulta App_PesquisarCliente. Se achar cliente com corretor responsável
// mapeado no Pulse, atribui o lead direto via RPC assign_lead_to_imoview_agent.
// Caso contrário retorna { assigned: false, reason } para o caller usar a
// roleta padrão (auto_distribute_lead).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { crypto as stdCrypto } from "https://deno.land/std@0.224.0/crypto/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const IMOVIEW_BASE = "https://api.imoview.com.br";
const FETCH_TIMEOUT_MS = 10_000;

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function md5Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await stdCrypto.subtle.digest("MD5", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function fetchWithTimeout(url: string, opts: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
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
  const url = `${IMOVIEW_BASE}/Usuario/App_ValidarAcesso?email=${encodeURIComponent(email)}&senha=${encodeURIComponent(md5Hash)}`;
  const res = await fetchWithTimeout(url, { headers: { chave: imoviewApiKey } });
  if (!res.ok) { await res.text(); return { code: null }; }
  const parsed = await res.json().catch(() => ({} as Record<string, unknown>));
  const code = String((parsed as any).codigoacesso ?? (parsed as any).CodigoAcesso ?? "");
  const userId = Number((parsed as any).codigousuario ?? (parsed as any).CodigoUsuario ?? 0);
  if (code) cachedAuth = { code, userId: userId || undefined, expiresAt: now + 10 * 60 * 1000 };
  return { code: code || null, userId: userId || undefined };
}

// Normaliza telefone para vários formatos de busca (BR)
function buildPhoneVariants(phone: string): string[] {
  const digits = phone.replace(/\D/g, "");
  const variants = new Set<string>();
  variants.add(digits);
  if (digits.startsWith("55") && digits.length >= 12) variants.add(digits.slice(2));
  if (digits.length >= 10 && !digits.startsWith("55")) variants.add("55" + digits);
  // Últimos 9 dígitos (fallback útil em buscas por texto)
  if (digits.length >= 9) variants.add(digits.slice(-9));
  if (digits.length >= 8) variants.add(digits.slice(-8));
  return [...variants].filter(Boolean);
}

type ImoviewClient = {
  codigocliente?: string | number;
  CodigoCliente?: string | number;
  nome?: string;
  Nome?: string;
  telefone?: string;
  Telefone?: string;
  celular?: string;
  Celular?: string;
  email?: string;
  Email?: string;
  codigocorretor?: string | number;
  CodigoCorretor?: string | number;
  codigousuariocorretor?: string | number;
  CodigoUsuarioCorretor?: string | number;
  codigousuario?: string | number;
  CodigoUsuario?: string | number;
  nomecorretor?: string;
  NomeCorretor?: string;
  nomeUsuario?: string;
  NomeUsuario?: string;
};

async function searchImoviewClient(
  imoviewApiKey: string,
  codigoAcesso: string,
  appUserId: number | undefined,
  phone: string,
): Promise<{ client: ImoviewClient | null; raw: unknown; queriedWith: string | null }> {
  const variants = buildPhoneVariants(phone);
  const headers: Record<string, string> = { chave: imoviewApiKey, codigoacesso: codigoAcesso };

  for (const variant of variants) {
    const params = new URLSearchParams();
    params.set("texto", variant);
    if (appUserId) params.set("codigoUsuario", String(appUserId));
    const url = `${IMOVIEW_BASE}/Cliente/App_PesquisarCliente?${params.toString()}`;

    const res = await fetchWithTimeout(url, { headers });
    if (!res.ok) {
      await res.text();
      continue;
    }
    const data: any = await res.json().catch(() => null);
    if (!data) continue;

    // Resposta pode vir como array, ou objeto com prop "clientes"/"itens"/"data"
    const list: ImoviewClient[] = Array.isArray(data)
      ? data
      : (data.clientes ?? data.Clientes ?? data.itens ?? data.Itens ?? data.data ?? []);

    if (Array.isArray(list) && list.length > 0) {
      // Match preferencial: telefone que termine no mesmo dígito de variant
      const last8 = variant.slice(-8);
      const exact = list.find((c) => {
        const tel = String(c.telefone ?? c.Telefone ?? c.celular ?? c.Celular ?? "")
          .replace(/\D/g, "");
        return tel.endsWith(last8);
      });
      const chosen = exact ?? list[0];
      return { client: chosen, raw: data, queriedWith: variant };
    }
  }

  return { client: null, raw: null, queriedWith: null };
}

function pick<T = string>(c: ImoviewClient, ...keys: string[]): T | undefined {
  for (const k of keys) {
    const v = (c as any)[k];
    if (v !== undefined && v !== null && v !== "") return v as T;
  }
  return undefined;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonRes({ error: "Method not allowed" }, 405);

  let body: { lead_id?: string; phone?: string; dry_run?: boolean };
  try { body = await req.json(); } catch { return jsonRes({ error: "Invalid JSON" }, 400); }

  const lead_id = body.lead_id?.trim();
  const phone = (body.phone ?? "").trim();
  const dryRun = !!body.dry_run;

  if (!phone) return jsonRes({ assigned: false, reason: "missing_phone" });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Verifica se a integração está habilitada e se a feature flag está ligada
  const { data: settings } = await supabase
    .from("integration_imoview_settings")
    .select("enabled, lookup_before_distribution_enabled")
    .limit(1).maybeSingle();

  if (!settings?.enabled) return jsonRes({ assigned: false, reason: "imoview_disabled" });
  if (!settings.lookup_before_distribution_enabled && !dryRun) {
    return jsonRes({ assigned: false, reason: "feature_disabled" });
  }

  const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
  if (!imoviewApiKey) return jsonRes({ assigned: false, reason: "missing_api_key" });

  // Phones inválidos (LID) não buscam
  if (/\d+@lid/i.test(phone) || phone.replace(/\D/g, "").length < 8) {
    return jsonRes({ assigned: false, reason: "invalid_phone" });
  }

  try {
    const { code: codigoAcesso, userId: appUserId } = await getCodigoAcesso(imoviewApiKey);
    if (!codigoAcesso) return jsonRes({ assigned: false, reason: "auth_failed" });

    const { client, queriedWith, raw } = await searchImoviewClient(imoviewApiKey, codigoAcesso, appUserId, phone);

    if (!client) {
      return jsonRes({ assigned: false, reason: "not_found", queriedWith, ...(dryRun ? { raw } : {}) });
    }

    const codigocliente = String(pick(client, "codigocliente", "CodigoCliente") ?? "");
    const corretorCodigo = String(
      pick(client, "codigousuariocorretor", "CodigoUsuarioCorretor", "codigousuario", "CodigoUsuario", "codigocorretor", "CodigoCorretor") ?? ""
    );
    const corretorNome = String(pick(client, "nomecorretor", "NomeCorretor", "nomeUsuario", "NomeUsuario") ?? "");

    if (!corretorCodigo) {
      return jsonRes({
        assigned: false, reason: "no_responsible_agent",
        codigocliente, ...(dryRun ? { client, raw } : {}),
      });
    }

    // Resolve o user_id do Pulse a partir do código do corretor Imoview
    let pulseUserId: string | null = null;

    // 1) Match por imoview_sync_map (entity_type=agent)
    const { data: mapRow } = await supabase
      .from("imoview_sync_map")
      .select("local_id")
      .eq("entity_type", "agent")
      .eq("imoview_id", corretorCodigo)
      .maybeSingle();
    if (mapRow?.local_id) pulseUserId = mapRow.local_id as string;

    // 2) Fallback por nome
    if (!pulseUserId && corretorNome) {
      const { data: byName } = await supabase
        .from("profiles")
        .select("id")
        .ilike("name", corretorNome)
        .limit(2);
      if (byName && byName.length === 1) pulseUserId = byName[0].id as string;
    }

    if (!pulseUserId) {
      // Não tem mapeamento — registra audit e devolve para roleta
      if (lead_id && !dryRun) {
        await supabase.from("audit_events").insert({
          lead_id,
          action: "LEAD_IMOVIEW_AGENT_UNMAPPED",
          metadata: {
            codigocliente, corretor_codigo: corretorCodigo, corretor_nome: corretorNome,
            phone, queriedWith,
          },
        });
      }
      return jsonRes({
        assigned: false, reason: "agent_unmapped",
        codigocliente, corretor_codigo: corretorCodigo, corretor_nome: corretorNome,
        ...(dryRun ? { client, raw } : {}),
      });
    }

    if (dryRun || !lead_id) {
      return jsonRes({
        assigned: false, reason: "dry_run_match",
        codigocliente, corretor_codigo: corretorCodigo, corretor_nome: corretorNome,
        pulse_user_id: pulseUserId,
        ...(dryRun ? { client, raw } : {}),
      });
    }

    // Atribui via RPC
    const { data: rpcRes, error: rpcErr } = await supabase.rpc("assign_lead_to_imoview_agent", {
      p_lead_id: lead_id,
      p_user_id: pulseUserId,
      p_imoview_codigocliente: codigocliente || null,
      p_imoview_corretor_nome: corretorNome || null,
      p_imoview_corretor_codigo: corretorCodigo || null,
    });

    if (rpcErr) {
      console.warn("[imoview-pre-distribute] RPC error:", rpcErr.message);
      return jsonRes({ assigned: false, reason: "rpc_error", error: rpcErr.message });
    }

    const result = rpcRes as any;
    if (!result?.success) {
      return jsonRes({ assigned: false, reason: result?.error ?? "rpc_failed" });
    }

    return jsonRes({
      assigned: true,
      assigned_to: result.assigned_to,
      assigned_name: result.assigned_name,
      codigocliente,
      corretor_codigo: corretorCodigo,
      corretor_nome: corretorNome,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown_error";
    console.error("[imoview-pre-distribute] error:", message);
    return jsonRes({ assigned: false, reason: "exception", error: message });
  }
});
