// resolve-lid-phones
// Cron-driven reconciliation: turns @lid placeholders into real phones.
// Camadas 2 + 3 do plano:
//   (2) consulta a Z-API (chat-metadata / contacts) por lead pendente
//   (3) garimpa whatsapp_messages.raw_payload procurando phone real já recebido
//
// Atualiza leads.phone → o trigger auto_distribute_on_phone_fill cuida da roleta.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const MAX_LEADS_PER_RUN = 50;
const ZAPI_TIMEOUT_MS = 4000;

function isLid(phone: string | null | undefined): boolean {
  if (!phone) return true;
  return /@lid/i.test(phone);
}

function normalizePhone(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  let p = String(raw).trim();
  if (!p || /@lid/i.test(p)) return null;
  // strip @c.us / @s.whatsapp.net
  p = p.replace(/@.*$/, "");
  // strip non-digits
  p = p.replace(/\D/g, "");
  if (!p) return null;
  // BR normalization
  if (p.length >= 12 && p.startsWith("55")) p = p.slice(2);
  if (p.length >= 11 && p.startsWith("0")) p = p.slice(1);
  if (p.length < 10) return null;
  return p;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = ZAPI_TIMEOUT_MS): Promise<Response | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    console.warn("[resolve-lid] fetch error:", (e as Error).message);
    return null;
  } finally {
    clearTimeout(t);
  }
}

interface ZapiCreds {
  zapi_instance_id: string;
  zapi_token: string;
  zapi_client_token: string | null;
}

async function tryZapiResolve(creds: ZapiCreds, lid: string): Promise<string | null> {
  const headers: Record<string, string> = {};
  if (creds.zapi_client_token) headers["Client-Token"] = creds.zapi_client_token;

  const lidEncoded = encodeURIComponent(lid);
  const base = `https://api.z-api.io/instances/${creds.zapi_instance_id}/token/${creds.zapi_token}`;

  // Apenas /contacts/{lid} retorna phone real quando a Z-API tem o contato.
  // /phone-exists ecoa o próprio LID como phone (falso positivo) — não usar.
  // /chat-metadata e /contacts/lid/* não existem na Z-API.
  const endpoints = [`${base}/contacts/${lidEncoded}`];

  for (const url of endpoints) {
    const res = await fetchWithTimeout(url, { headers });
    if (!res) continue;
    const txt = await res.text().catch(() => "");
    console.log(`[resolve-lid][zapi] ${url.replace(creds.zapi_token, "***")} → ${res.status} ${txt.slice(0, 250)}`);
    if (res.ok) {
      try {
        const j = JSON.parse(txt);
        const p = normalizePhone(j?.phone ?? j?.id ?? j?.contact?.phone);
        if (p) return p;
      } catch { /* ignore */ }
    }
  }

  return null;
}

function extractPhoneFromPayload(payload: any): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = [
    payload.participantPhone,
    payload.senderPhone,
    payload.participant,
    payload.author,
    payload.from,
    payload.phone,
  ];
  for (const c of candidates) {
    const p = normalizePhone(c);
    if (p) return p;
  }
  return null;
}

async function applyResolution(
  supabase: any,
  leadId: string,
  remoteJid: string,
  phone: string,
  source: string,
): Promise<void> {
  await supabase
    .from("leads")
    .update({ phone, updated_at: new Date().toISOString() })
    .eq("id", leadId);

  await supabase
    .from("whatsapp_conversations")
    .update({ phone })
    .eq("remote_jid", remoteJid);

  await supabase.from("audit_events").insert({
    user_id: null,
    lead_id: leadId,
    action: "LID_AUTO_RESOLVED",
    metadata: { remote_jid: remoteJid, resolved_phone: phone, source },
  });

  console.log(`[resolve-lid] resolved lead ${leadId} via ${source} → ${phone}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const stats = { scanned: 0, resolved_zapi: 0, resolved_payload: 0, failed: 0 };

  try {
    // Pega leads pendentes (phone null OR @lid), só os ainda no pool, novos, últimas 72h
    const cutoff = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
    const { data: pending, error } = await supabase
      .from("leads")
      .select("id, phone, whatsapp_remote_jid, whatsapp_instance, created_at")
      .is("assigned_to", null)
      .eq("status", "novo")
      .gte("created_at", cutoff)
      .not("whatsapp_remote_jid", "is", null)
      .order("created_at", { ascending: false })
      .limit(MAX_LEADS_PER_RUN);

    if (error) throw error;

    const leads = (pending ?? []).filter((l: any) => isLid(l.phone) && l.whatsapp_remote_jid);
    stats.scanned = leads.length;

    // cache de credenciais por instância
    const credsCache = new Map<string, ZapiCreds | null>();
    async function getCreds(instanceName: string): Promise<ZapiCreds | null> {
      if (credsCache.has(instanceName)) return credsCache.get(instanceName)!;
      const { data } = await supabase
        .from("whatsapp_instances")
        .select("zapi_instance_id, zapi_token, zapi_client_token")
        .eq("instance_name", instanceName)
        .maybeSingle();
      const c = data && data.zapi_instance_id && data.zapi_token ? data as ZapiCreds : null;
      credsCache.set(instanceName, c);
      return c;
    }

    for (const lead of leads) {
      try {
        const lid = lead.whatsapp_remote_jid as string;
        let resolved: string | null = null;

        // Camada 3 — varre payloads recentes do mesmo remote_jid
        const { data: msgs } = await supabase
          .from("whatsapp_messages")
          .select("raw_payload")
          .eq("remote_jid", lid)
          .order("created_at", { ascending: false })
          .limit(20);

        for (const m of msgs ?? []) {
          const p = extractPhoneFromPayload(m.raw_payload);
          if (p) { resolved = p; break; }
        }

        if (resolved) {
          await applyResolution(supabase, lead.id, lid, resolved, "payload_scan");
          stats.resolved_payload++;
          continue;
        }

        // Camada 2 — chamada ativa Z-API
        if (!lead.whatsapp_instance) { stats.failed++; continue; }
        const creds = await getCreds(lead.whatsapp_instance);
        if (!creds) { stats.failed++; continue; }

        resolved = await tryZapiResolve(creds, lid);
        if (resolved) {
          await applyResolution(supabase, lead.id, lid, resolved, "zapi_metadata");
          stats.resolved_zapi++;
        } else {
          stats.failed++;
        }
      } catch (e) {
        console.warn("[resolve-lid] lead error:", (e as Error).message);
        stats.failed++;
      }
    }

    console.log("[resolve-lid] run complete", stats);
    return new Response(JSON.stringify({ ok: true, ...stats }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("[resolve-lid] fatal:", (e as Error).message);
    return new Response(JSON.stringify({ ok: false, error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
