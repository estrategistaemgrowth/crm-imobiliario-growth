import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

interface ExtractedMessage {
  instance_name: string;
  message_id: string;
  remote_jid: string;
  phone: string | null;
  push_name: string | null;
  from_me: boolean;
  message_type: string;
  message_text: string | null;
  message_timestamp: string | null;
  image_url: string | null;
  audio_url: string | null;
}

function extractZapiMessage(payload: any): ExtractedMessage | null {
  try {
    // Z-API webhook payload structure
    const isGroup = payload.isGroup === true;
    const isNewsletter = payload.isNewsletter === true;
    if (isGroup || isNewsletter) return null;

    const rawPhone = payload.phone ?? null;
    const chatLid = payload.chatLid ?? null;
    const fromMe = payload.fromMe === true;
    const messageId = payload.messageId ?? "";
    const instanceId = payload.instanceId ?? "";
    const pushName = payload.senderName ?? payload.chatName ?? null;

    if (!messageId || (!rawPhone && !chatLid)) return null;

    // Detect Meta LID (Link ID). chatLid identifica conversa de anúncio,
    // mas o payload.phone pode já trazer o número real em alguns casos.
    // Só tratamos como LID quando o próprio campo phone vier com sufixo @lid.
    const rawPhoneValue = rawPhone ? String(rawPhone).trim() : "";
    const isPhoneLid =
      rawPhoneValue === "" ||
      /@lid$/i.test(rawPhoneValue) ||
      rawPhoneValue.includes("@lid");
    const phone = isPhoneLid ? null : rawPhoneValue;

    // For remote_jid: prefer chatLid (stable LID), else use rawPhone
    const jidBase = chatLid ?? rawPhone;
    const remote_jid = jidBase?.includes("@") ? jidBase : `${jidBase}@s.whatsapp.net`;

    // Extract text based on message type
    let message_text: string | null = null;
    let message_type = "unknown";
    let image_url: string | null = null;
    let audio_url: string | null = null;

    if (payload.text?.message) {
      message_text = payload.text.message;
      message_type = "text";
    } else if (payload.image) {
      message_text = payload.image.caption ?? null;
      message_type = "image";
      image_url = payload.image.imageUrl ?? null;
    } else if (payload.video?.caption) {
      message_text = payload.video.caption;
      message_type = "video";
    } else if (payload.video?.videoUrl) {
      message_type = "video";
    } else if (payload.audio?.audioUrl) {
      message_type = "audio";
      audio_url = payload.audio.audioUrl ?? null;
    } else if (payload.document?.documentUrl) {
      message_type = "document";
    } else if (payload.sticker?.stickerUrl) {
      message_type = "sticker";
    } else if (payload.contact?.displayName) {
      message_type = "contact";
    } else if (payload.location?.latitude) {
      message_type = "location";
    }

    // Timestamp
    let message_timestamp: string | null = null;
    const momment = payload.momment ?? payload.moment;
    if (momment) {
      const ts = typeof momment === "number" ? momment : parseInt(String(momment), 10);
      if (!isNaN(ts)) {
        // Z-API sends timestamp in milliseconds
        message_timestamp = new Date(ts).toISOString();
      }
    }

    return {
      instance_name: instanceId,
      message_id: messageId,
      remote_jid,
      phone,
      push_name: pushName && String(pushName).trim() ? String(pushName).trim() : null,
      from_me: fromMe,
      message_type,
      message_text,
      message_timestamp,
      image_url,
      audio_url,
    };
  } catch (e) {
    console.error("[zapi-webhook] extractZapiMessage error:", e);
    return null;
  }
}

function inferLeadTags(
  messageText: string | null,
  tagRules: Array<{ contains_any: string[]; add_tags: string[] }>
): string[] {
  const tags: Set<string> = new Set();
  const text = (messageText ?? "").toLowerCase();

  // Hardcoded keyword tags
  const keywordMap: Array<[string[], string]> = [
    [["apartamento", "apto", " ap "], "apartamento"],
    [["casa", "sobrado"], "casa"],
    [["investir", "investimento", "investidor"], "investidor"],
    [["aluguel", "locação", "locacao", "alugar"], "locacao"],
    [["financiamento", "financiar", "parcela"], "financiamento"],
    [["terreno", "lote", "loteamento"], "terreno"],
  ];

  for (const [keywords, tag] of keywordMap) {
    if (keywords.some((kw) => text.includes(kw))) {
      tags.add(tag);
    }
  }

  // Custom rules from DB
  for (const rule of tagRules) {
    if (rule.contains_any.some((kw) => text.includes(kw.toLowerCase()))) {
      rule.add_tags.forEach((t) => tags.add(t));
    }
  }

  return Array.from(tags);
}

/**
 * Classifica a intenção atual sem deixar uma referência histórica a aluguel
 * bloquear um cliente que está perguntando explicitamente sobre compra/venda.
 */
function isCurrentRentalIntent(messageText: string | null, inferredTags: string[] = []): boolean {
  const text = (messageText ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const hasSaleIntent = /\b(comprar|compra|venda|vender|a venda|financiar|financiamento)\b/i.test(text);
  if (hasSaleIntent) return false;

  return inferredTags.includes("locacao") || /\b(aluguel|alugar|aluga|locacao|locar)\b/i.test(text);
}

// ─── LID → Phone resolver (Camada 1) ────────────────────────────────────────
function normalizeLidPhone(raw: any): string | null {
  if (raw === null || raw === undefined) return null;
  let p = String(raw).trim();
  if (!p || /@lid/i.test(p)) return null;
  p = p.replace(/@.*$/, "").replace(/\D/g, "");
  if (!p) return null;
  if (p.length >= 12 && p.startsWith("55")) p = p.slice(2);
  if (p.length >= 11 && p.startsWith("0")) p = p.slice(1);
  if (p.length < 10) return null;
  return p;
}

async function resolveLidPhone(
  supabase: any,
  payload: any,
  lid: string,
  instanceName: string | null,
): Promise<string | null> {
  // (a) Procurar phone real dentro do próprio payload (participantPhone, senderPhone, etc.)
  const candidates = [
    payload?.participantPhone,
    payload?.senderPhone,
    payload?.participant,
    payload?.author,
  ];
  for (const c of candidates) {
    const p = normalizeLidPhone(c);
    if (p) return p;
  }

  // (b) Chamada ativa Z-API
  if (!instanceName) return null;
  try {
    const { data: inst } = await supabase
      .from("whatsapp_instances")
      .select("zapi_instance_id, zapi_token, zapi_client_token")
      .eq("instance_name", instanceName)
      .maybeSingle();
    if (!inst?.zapi_instance_id || !inst?.zapi_token) return null;

    const headers: Record<string, string> = {};
    if (inst.zapi_client_token) headers["Client-Token"] = inst.zapi_client_token;
    const base = `https://api.z-api.io/instances/${inst.zapi_instance_id}/token/${inst.zapi_token}`;
    const lidEnc = encodeURIComponent(lid);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      // Apenas /contacts/{lid} retorna phone real. /phone-exists ecoa o LID
      // como phone (falso positivo) — não usar. /chat-metadata não existe.
      const res = await fetch(`${base}/contacts/${lidEnc}`, { headers, signal: ctrl.signal }).catch(() => null);
      if (res && res.ok) {
        const j = await res.json().catch(() => null);
        const p = normalizeLidPhone(j?.phone);
        if (p) return p;
      } else if (res) {
        await res.text().catch(() => {});
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    console.warn("[zapi-webhook] resolveLidPhone error:", (e as Error).message);
  }
  return null;
}



async function sendAutoReply(
  supabase: any,
  instanceName: string,
  phone: string,
  remoteJid: string | null,
  messageText: string | null,
  isFirstInbound: boolean,
  leadId: string | null
) {
  try {
    // Get instance credentials
    const { data: inst } = await supabase
      .from("whatsapp_instances")
      .select("zapi_instance_id, zapi_token, zapi_client_token")
      .eq("instance_name", instanceName)
      .eq("is_active", true)
      .maybeSingle();

    if (!inst?.zapi_instance_id || !inst?.zapi_token) {
      console.warn("[zapi-webhook] auto-reply: no instance credentials found for", instanceName);
      return;
    }

    // Get active auto-reply rules
    const { data: rules } = await supabase
      .from("whatsapp_auto_replies")
      .select("*")
      .eq("is_active", true)
      .order("priority", { ascending: true });

    if (!rules || rules.length === 0) return;

    // Collect all matching rules
    const matchedRules: any[] = [];

    if (isFirstInbound) {
      // Collect ALL welcome rules (support multiple welcome messages with different delays)
      const welcomeRules = rules.filter((r: any) => r.rule_type === "welcome");
      matchedRules.push(...welcomeRules);
    }

    // Check keyword rules (only if no welcome already matched)
    if (matchedRules.length === 0) {
      const text = (messageText ?? "").toLowerCase();
      for (const rule of rules) {
        if (rule.rule_type !== "keyword") continue;
        const keywords: string[] = rule.trigger_keywords ?? [];
        if (keywords.some((kw: string) => text.includes(kw.toLowerCase()))) {
          matchedRules.push(rule);
          break;
        }
      }
    }

    if (matchedRules.length === 0) return;

    // Process each matched rule
    for (const matchedRule of matchedRules) {
      const replyText = matchedRule.reply_message;
      const delayMinutes = matchedRule.delay_minutes ?? 0;

      // If delay > 0, schedule instead of sending immediately
      if (delayMinutes > 0) {
        const scheduledAt = new Date(Date.now() + delayMinutes * 60 * 1000).toISOString();
        console.log(`[zapi-webhook] auto-reply scheduled for ${delayMinutes}min to ${phone} at ${scheduledAt}`);
        await supabase.from("whatsapp_scheduled_messages").insert({
          instance_name: instanceName,
          phone,
          remote_jid: remoteJid,
          message: replyText,
          scheduled_at: scheduledAt,
          rule_id: matchedRule.id,
          lead_id: leadId,
        });
        continue;
      }

      // Send immediately via Z-API
      const zapiUrl = `https://api.z-api.io/instances/${inst.zapi_instance_id}/token/${inst.zapi_token}/send-text`;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (inst.zapi_client_token) {
        headers["Client-Token"] = inst.zapi_client_token;
      }
      console.log("[zapi-webhook] auto-reply sending to", phone, "| isFirstInbound:", isFirstInbound, "| rule:", replyText.substring(0, 40));
      const res = await fetch(zapiUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          phone: phone,
          message: replyText,
        }),
      });

      if (!res.ok) {
        const errBody = await res.text();
        console.warn("[zapi-webhook] auto-reply send failed:", res.status, errBody);
      } else {
        console.log("[zapi-webhook] auto-reply sent to", phone);
      }
    }
  } catch (err) {
    console.error("[zapi-webhook] auto-reply error:", err);
  }
}

// ─── Main Handler ────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Optional webhook secret validation
  const webhookSecret = Deno.env.get("WEBHOOK_SHARED_SECRET");
  if (webhookSecret) {
    const got = req.headers.get("x-webhook-secret");
    if (got !== webhookSecret) {
      return new Response(JSON.stringify({ ok: true, skipped: "bad_secret" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  // Always return 200 to not block the webhook
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ ok: true, skipped: "not POST" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload = await req.json();

    // Z-API sends a "type" field: "ReceivedCallBack" for incoming messages
    // Skip non-message events
    const eventType = payload.type ?? "";
    const normalizedEvent = eventType.toLowerCase();

    // ── Detect voice/video call events and auto-reply ──────────────────────
    const isCallEvent =
      normalizedEvent === "phonecallevent" ||
      payload.callDuration !== undefined ||
      payload.isCallMissedVideoCall !== undefined;

    if (isCallEvent) {
      console.log("[zapi-webhook] Call event detected, sending auto-reply");
      const callPhone = payload.phone ?? payload.from?.replace(/@.*$/, "").replace(/\D/g, "") ?? null;
      if (callPhone) {
        const supabaseCall = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
          { auth: { persistSession: false } }
        );

        // Get call_rejected rule
        const { data: callRule } = await supabaseCall
          .from("whatsapp_auto_replies")
          .select("reply_message, is_active")
          .eq("rule_type", "call_rejected")
          .eq("is_active", true)
          .maybeSingle();

        if (callRule) {
          // Find instance credentials
          const zapiInstanceId = payload.instanceId ?? "";
          let instName = zapiInstanceId;
          const { data: instLookup } = await supabaseCall
            .from("whatsapp_instances")
            .select("instance_name, zapi_instance_id, zapi_token, zapi_client_token")
            .eq("zapi_instance_id", zapiInstanceId)
            .eq("is_active", true)
            .maybeSingle();

          if (instLookup?.zapi_instance_id && instLookup?.zapi_token) {
            const zapiUrl = `https://api.z-api.io/instances/${instLookup.zapi_instance_id}/token/${instLookup.zapi_token}/send-text`;
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (instLookup.zapi_client_token) headers["Client-Token"] = instLookup.zapi_client_token;

            const res = await fetch(zapiUrl, {
              method: "POST",
              headers,
              body: JSON.stringify({ phone: callPhone, message: callRule.reply_message }),
            });
            if (!res.ok) {
              console.warn("[zapi-webhook] call auto-reply failed:", res.status, await res.text());
            } else {
              console.log("[zapi-webhook] call auto-reply sent to", callPhone);
            }
          }
        }
      }
      return new Response(JSON.stringify({ ok: true, handled: "call_auto_reply" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (eventType && normalizedEvent !== "receivedcallback" && normalizedEvent !== "messagestatuscallback") {
      console.log("[zapi-webhook] skipped non-message event:", eventType);
      return new Response(JSON.stringify({ ok: true, skipped: eventType }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const extracted = extractZapiMessage(payload);
    if (!extracted) {
      console.log("[zapi-webhook] skipped: could not extract message");
      return new Response(JSON.stringify({ ok: true, skipped: "not_extractable" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } }
    );

    // Check phone blacklist from DB (normalize: digits-only, with/without 55 prefix, last 10 digits)
    if (extracted.phone) {
      const digitsOnly = String(extracted.phone).replace(/\D/g, "");
      let withoutCountry = digitsOnly;
      if (withoutCountry.length >= 12 && withoutCountry.startsWith("55")) {
        withoutCountry = withoutCountry.slice(2);
      }
      const lastTen = digitsOnly.slice(-10); // fuzzy match for any format variation (with/without 9th digit)
      const variants = Array.from(new Set([
        extracted.phone,
        digitsOnly,
        withoutCountry,
        `55${withoutCountry}`,
      ].filter(Boolean)));

      // Exact-variant check
      const { data: blocked } = await supabase
        .from("phone_blacklist")
        .select("id")
        .in("phone", variants)
        .maybeSingle();

      // Fallback fuzzy check by last 10 digits (catches "9" prefix differences and formatting)
      let fuzzyBlocked = blocked;
      if (!fuzzyBlocked && lastTen.length >= 8) {
        const { data: bl } = await supabase
          .from("phone_blacklist")
          .select("id, phone");
        fuzzyBlocked = (bl ?? []).find((b: any) => {
          const bDigits = String(b.phone).replace(/\D/g, "");
          return bDigits.slice(-8) === lastTen.slice(-8);
        }) ?? null;
      }

      if (fuzzyBlocked) {
        console.log(`[zapi-webhook] Blocked blacklisted number: ${extracted.phone}`);
        return new Response(JSON.stringify({ ok: true, skipped: "blacklisted" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // We need to find our internal instance by zapi_instance_id
    let instanceName = extracted.instance_name;
    if (instanceName) {
      const { data: inst } = await supabase
        .from("whatsapp_instances")
        .select("instance_name")
        .eq("zapi_instance_id", instanceName)
        .eq("is_active", true)
        .maybeSingle();
      if (inst) {
        instanceName = inst.instance_name;
      }
    }

    // ── Camada 1: tentar resolver @lid → telefone real antes de qualquer coisa
    if (!extracted.phone && extracted.remote_jid?.endsWith("@lid")) {
      const resolved = await resolveLidPhone(supabase, payload, extracted.remote_jid, instanceName);
      if (resolved) {
        console.log(`[zapi-webhook] LID resolvido inline: ${extracted.remote_jid} → ${resolved}`);
        extracted.phone = resolved;
      }
    }


    const { data: savedMsg } = await supabase
      .from("whatsapp_messages")
      .upsert(
        {
          instance_name: instanceName,
          message_id: extracted.message_id,
          remote_jid: extracted.remote_jid,
          phone: extracted.phone,
          push_name: extracted.push_name,
          from_me: extracted.from_me,
          message_type: extracted.message_type,
          message_text: extracted.message_text,
          message_timestamp: extracted.message_timestamp,
          raw_payload: payload,
          processed: false,
        },
        { onConflict: "instance_name,message_id", ignoreDuplicates: true }
      )
      .select("id, processed")
      .maybeSingle();

    // If no row returned, it was a duplicate — skip
    if (!savedMsg) {
      console.log("[zapi-webhook] duplicate message, skipping:", extracted.message_id);
      return new Response(JSON.stringify({ ok: true, skipped: "duplicate" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Only process received messages (not status updates)
    if (normalizedEvent === "messagestatuscallback") {
      await supabase.from("whatsapp_messages").update({ processed: true }).eq("id", savedMsg.id);
      return new Response(JSON.stringify({ ok: true, event: "status_update" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2.5 Outbound from_me=true → auto-complete FIRST_MESSAGE_SENT and move lead to em_atendimento
    if (extracted.from_me) {
      try {
        // Resolve lead by remote_jid (existing conversation or any prior message)
        let outLeadId: string | null = null;
        const { data: convRow } = await supabase
          .from("whatsapp_conversations")
          .select("lead_id")
          .eq("instance_name", instanceName)
          .eq("remote_jid", extracted.remote_jid)
          .maybeSingle();
        outLeadId = convRow?.lead_id ?? null;

        if (!outLeadId) {
          const { data: priorMsg } = await supabase
            .from("whatsapp_messages")
            .select("lead_id")
            .eq("remote_jid", extracted.remote_jid)
            .eq("instance_name", instanceName)
            .not("lead_id", "is", null)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          outLeadId = priorMsg?.lead_id ?? null;
        }

        // Fallback: match by phone
        if (!outLeadId && extracted.phone) {
          const cleanDigits = extracted.phone.replace(/\D/g, "");
          let normalizedPhone = cleanDigits;
          if (normalizedPhone.length >= 12 && normalizedPhone.startsWith("55")) {
            normalizedPhone = normalizedPhone.slice(2);
          }
          const phoneVariants = [extracted.phone, normalizedPhone, `55${normalizedPhone}`];
          const phoneFilter = phoneVariants.map((p) => `phone.eq.${p}`).join(",");
          const { data: phoneLead } = await supabase
            .from("leads")
            .select("id")
            .or(phoneFilter)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          outLeadId = phoneLead?.id ?? null;
        }

        if (outLeadId) {
          // Link outbound message to lead
          await supabase.from("whatsapp_messages")
            .update({ lead_id: outLeadId, processed: true })
            .eq("id", savedMsg.id);

          // Fetch lead state
          const { data: leadRow } = await supabase
            .from("leads")
            .select("id, status, assigned_to, first_contact_at, name, email, phone")
            .eq("id", outLeadId)
            .maybeSingle();

          if (leadRow?.assigned_to) {
            const nowIso = new Date().toISOString();

            // Mark FIRST_MESSAGE_SENT done (or insert if missing)
            const { data: existingTask } = await supabase
              .from("lead_tasks")
              .select("id, status")
              .eq("lead_id", outLeadId)
              .eq("task_type", "FIRST_MESSAGE_SENT")
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();

            if (existingTask && existingTask.status !== "done") {
              await supabase.from("lead_tasks").update({
                status: "done",
                completed_at: nowIso,
                updated_at: nowIso,
                payload: { auto_marked: true, source: "zapi_outbound", message_id: extracted.message_id },
              }).eq("id", existingTask.id);
              console.log(`[zapi-webhook] FIRST_MESSAGE_SENT auto-completed for lead ${outLeadId}`);
            } else if (!existingTask) {
              await supabase.from("lead_tasks").insert({
                lead_id: outLeadId,
                user_id: leadRow.assigned_to,
                task_type: "FIRST_MESSAGE_SENT",
                required_day_offset: 0,
                status: "done",
                completed_at: nowIso,
                payload: { auto_marked: true, source: "zapi_outbound", message_id: extracted.message_id },
              });
              console.log(`[zapi-webhook] FIRST_MESSAGE_SENT auto-created+done for lead ${outLeadId}`);
            }

            // Move lead novo → em_atendimento
            if (leadRow.status === "novo") {
              await supabase.from("leads")
                .update({ status: "em_atendimento", updated_at: nowIso })
                .eq("id", outLeadId)
                .eq("status", "novo");

              await supabase.from("audit_events").insert({
                lead_id: outLeadId,
                user_id: leadRow.assigned_to,
                action: "STATUS_CHANGED",
                metadata: { from: "novo", to: "em_atendimento", source: "zapi_outbound_auto" },
              });
            }

            // Set first_contact_at if missing
            if (!leadRow.first_contact_at) {
              await supabase.from("leads")
                .update({ first_contact_at: nowIso, updated_at: nowIso })
                .eq("id", outLeadId)
                .is("first_contact_at", null);
            }

            // Fire CAPI Lead conversion (non-blocking)
            supabase.functions.invoke("meta-send-conversion", {
              body: {
                event_name: "Lead",
                lead_id: outLeadId,
                email: leadRow.email,
                phone: leadRow.phone,
                name: leadRow.name,
              },
            }).catch((e) => console.warn("[CAPI] zapi-outbound error:", e?.message));
          }
        }
      } catch (err) {
        console.error("[zapi-webhook] from_me processing error:", err);
      }

      return new Response(JSON.stringify({ ok: true, event: "from_me_processed" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 3. Upsert conversation
    const now = new Date().toISOString();

    const { data: existingConv } = await supabase
      .from("whatsapp_conversations")
      .select("id, lead_id, first_inbound_at, push_name, assigned_to")
      .eq("instance_name", instanceName)
      .eq("remote_jid", extracted.remote_jid)
      .maybeSingle();

    let conversationId: string;
    let isFirstInbound = false;

    if (existingConv) {
      conversationId = existingConv.id;
      const updateData: any = { last_message_at: now };
      if (extracted.phone) updateData.phone = extracted.phone;
      if (extracted.push_name && !existingConv.push_name) {
        updateData.push_name = extracted.push_name;
      }

      await supabase.from("whatsapp_conversations").update(updateData).eq("id", conversationId);

      // ── LID phone resolution: if this conversation previously had no real phone
      // and now we got one, update the linked lead's phone
      if (extracted.phone && existingConv.lead_id) {
        const { data: linkedLead } = await supabase
          .from("leads")
          .select("id, phone, assigned_to, status")
          .eq("id", existingConv.lead_id)
          .maybeSingle();
        if (linkedLead && (!linkedLead.phone || /\d+@lid/i.test(linkedLead.phone))) {
          console.log(`[zapi-webhook] LID resolved! Updating lead ${linkedLead.id} phone to ${extracted.phone}`);
          await supabase.from("leads")
            .update({ phone: extracted.phone, updated_at: now })
            .eq("id", linkedLead.id);

          // Auto-distribute if lead is still unassigned and status "novo"
          if (!linkedLead.assigned_to || linkedLead.status === "novo") {
            console.log(`[zapi-webhook] LID resolved — triggering auto_distribute for lead ${linkedLead.id}`);
            const { data: distResult, error: distError } = await supabase.rpc("auto_distribute_lead", {
              p_lead_id: linkedLead.id,
            });
            if (distError) {
              console.warn("[zapi-webhook] LID auto-distribute error:", distError.message);
            } else {
              const dist = distResult as any;
              if (dist?.success) {
                console.log(`[zapi-webhook] LID lead ${linkedLead.id} distributed to ${dist.assigned_to}`);
                await supabase.from("whatsapp_conversations")
                  .update({ assigned_to: dist.assigned_to })
                  .eq("id", conversationId);
              } else {
                console.log(`[zapi-webhook] LID auto-distribute returned: ${dist?.message ?? "no corretor available"}`);
              }
            }
          }
        }
      }

      isFirstInbound = !existingConv.first_inbound_at && !extracted.from_me;
      if (isFirstInbound) {
        await supabase.from("whatsapp_conversations")
          .update({ first_inbound_at: extracted.message_timestamp ?? now })
          .eq("id", conversationId);
      }
    } else {
      const { data: newConv, error: convError } = await supabase
        .from("whatsapp_conversations")
        .insert({
          instance_name: instanceName,
          remote_jid: extracted.remote_jid,
          phone: extracted.phone,
          push_name: extracted.push_name,
          first_inbound_at: !extracted.from_me ? (extracted.message_timestamp ?? now) : null,
          last_message_at: now,
          status: "novo",
        })
        .select("id")
        .single();

      if (convError) {
        console.error("[zapi-webhook] conv insert error:", convError);
        return new Response(JSON.stringify({ ok: true, error: "conv_insert_failed" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      conversationId = newConv.id;
      isFirstInbound = !extracted.from_me;
    }

    // 4. Process first inbound message → create/link lead
    if (isFirstInbound && !extracted.from_me) {
      try {
        const [{ data: tagRules }, { data: campaignRules }] = await Promise.all([
          supabase
            .from("whatsapp_tag_rules")
            .select("contains_any, add_tags")
            .eq("is_active", true)
            .order("priority", { ascending: true }),
          supabase
            .from("whatsapp_campaign_tags")
            .select("id, label, match_keywords, match_mode, campaign_name, ad_name, ad_platform")
            .eq("is_active", true)
            .order("priority", { ascending: true }),
        ]);

        const tags = inferLeadTags(extracted.message_text, tagRules ?? []);

        // Campaign matching via pre-filled message keywords
        let matchedCampaign: { id: string; label: string; campaign_name: string | null; ad_name: string | null; ad_platform?: string } | null = null;
        const msgLower = (extracted.message_text ?? "").toLowerCase();
        // Normalize: remove punctuation, extra spaces, newlines for better matching
        const msgNormalized = msgLower.replace(/[.,;:!?\-–—()[\]{}"'`\n\r\t]/g, " ").replace(/\s+/g, " ").trim();

        for (const rule of (campaignRules ?? [])) {
          const keywords: string[] = rule.match_keywords ?? [];
          if (keywords.length === 0) continue;
          if (rule.match_mode === "exact") {
            // Normalize keywords the same way for forgiving comparison
            if (keywords.some((kw: string) => {
              const kwNormalized = kw.toLowerCase().replace(/[.,;:!?\-–—()[\]{}"'`\n\r\t]/g, " ").replace(/\s+/g, " ").trim();
              return msgNormalized === kwNormalized || msgNormalized.includes(kwNormalized);
            })) {
              matchedCampaign = rule;
              break;
            }
          } else {
            // contains_any (default)
            if (keywords.some((kw: string) => msgLower.includes(kw.toLowerCase()))) {
              matchedCampaign = rule;
              break;
            }
          }
        }

        // Fallback: auto-detect property code from message pattern (e.g., "imóvel: 18290" or "imóvel 18290")
        if (!matchedCampaign) {
          const propertyCodeMatch = msgLower.match(/im[oó]vel[:\s]*(\d{4,6})/i);
          if (propertyCodeMatch) {
            const code = propertyCodeMatch[1];
            console.log(`[zapi-webhook] Auto-detected property code from message: ${code}`);
            matchedCampaign = {
              id: "auto-detected",
              label: `CÓDIGO ${code}`,
              campaign_name: `CÓDIGO ${code}`,
              ad_name: null,
              ad_platform: "meta",
            };
          }
        }

        console.log("[zapi-webhook] Campaign match result:", matchedCampaign ? matchedCampaign.label : "none");

        // Deduplicate lead by phone (exact match, then normalized variants, then last 6 digits)
        let existingLead: any = null;
        const rawPhone = extracted.phone ?? "";
        const cleanDigits = rawPhone.replace(/\D/g, "");
        let normalizedPhone = cleanDigits;
        if (normalizedPhone.length >= 12 && normalizedPhone.startsWith("55")) {
          normalizedPhone = normalizedPhone.slice(2);
        }
        if (normalizedPhone.length >= 11 && normalizedPhone.startsWith("0")) {
          normalizedPhone = normalizedPhone.slice(1);
        }
        const phoneVariants = normalizedPhone ? [rawPhone, normalizedPhone, `55${normalizedPhone}`] : [rawPhone];
        const lastSix = normalizedPhone.length >= 6 ? normalizedPhone.slice(-6) : null;

        // Step 1: Exact match by phone variants
        if (phoneVariants.length > 0) {
          const phoneFilter = phoneVariants.map(p => `phone.eq.${p}`).join(",");
          const { data } = await supabase
            .from("leads")
            .select("id, name, assigned_to, status")
            .or(phoneFilter)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          existingLead = data;
        }

        // Step 2: Match by whatsapp_remote_jid
        // IMPORTANT: Meta recicla o mesmo @lid entre usuários diferentes ao longo do tempo.
        // Para evitar colisão, só fazemos match por @lid se também bater push_name
        // OU se o lead anterior NÃO tiver phone real (ainda pendente de resolução).
        if (!existingLead) {
          const isLid = extracted.remote_jid?.endsWith("@lid");
          const { data: jidCandidates } = await supabase
            .from("leads")
            .select("id, name, assigned_to, status, phone")
            .eq("whatsapp_remote_jid", extracted.remote_jid)
            .order("created_at", { ascending: false })
            .limit(5);
          if (jidCandidates && jidCandidates.length > 0) {
            if (!isLid) {
              // Non-LID JIDs are stable per user — safe to match
              existingLead = jidCandidates[0];
            } else {
              // For @lid, require additional signal to confirm it's the same person
              const pushNameLower = (extracted.push_name ?? "").trim().toLowerCase();
              const match = jidCandidates.find((c: any) => {
                // (a) lead anterior sem phone (ainda LID puro) → mesmo "registro pendente"
                if (!c.phone) return true;
                // (b) push_name idêntico → provavelmente mesma pessoa
                if (pushNameLower && c.name?.trim().toLowerCase() === pushNameLower) return true;
                return false;
              });
              if (match) {
                existingLead = match;
              } else {
                console.log(`[zapi-webhook] @lid collision detected for ${extracted.remote_jid} — ${jidCandidates.length} prior lead(s) with different phone/name; creating new lead`);
              }
            }
          }
        }

        // Step 3: Match by last 6 digits of phone
        if (!existingLead && lastSix) {
          const { data: candidates } = await supabase
            .from("leads")
            .select("id, name, assigned_to, status")
            .like("phone", `%${lastSix}`)
            .order("created_at", { ascending: false })
            .limit(1);
          if (candidates && candidates.length > 0) {
            existingLead = candidates[0];
            console.log(`[zapi-webhook] dedup matched by last 6 digits (${lastSix}): lead ${existingLead.id}`);
          }
        }

        let leadId: string;

        if (existingLead) {
          leadId = existingLead.id;

          // ── REACTIVATE lost leads ──────────────────────────────────────
          const isLost = existingLead.status === "perdido";
          if (isLost) {
            console.log(`[zapi-webhook] Lead ${leadId} is 'perdido' — reactivating and redistributing`);

            // Reclassify category from the NEW message: an old 'locacao' tag
            // must not permanently block redistribution when the lead comes
            // back asking about a different (sale) property.
            const reactivationIsRental = isCurrentRentalIntent(extracted.message_text, tags);
            const reactivationPropertyCodeMatch = (extracted.message_text ?? "").match(/im[oó]vel[:\s]*(\d{4,6})/i);
            const reactivationPropertyCode = reactivationPropertyCodeMatch?.[1] ?? null;

            // Reset lead to "novo" for redistribution
            await supabase.from("leads").update({
              status: "novo",
              assigned_to: null,
              first_contact_at: null,
              lead_category: reactivationIsRental ? "locacao" : null,
              objection: reactivationIsRental ? "Interesse em locação" : null,
              // Nunca reutilizar o imóvel antigo de locação em um novo interesse.
              // Se a nova mensagem trouxer um código, ele passa a ser o interesse atual.
              property_code: reactivationPropertyCode,
              whatsapp_remote_jid: extracted.remote_jid,
              whatsapp_instance: instanceName,
              source_channel: "whatsapp",
              first_message: (extracted.message_text ?? "").substring(0, 500),
              updated_at: new Date().toISOString(),
              ...(tags.length > 0 ? { lead_tags: tags } : {}),
              ...(matchedCampaign ? {
                campaign: matchedCampaign.campaign_name || matchedCampaign.label,
                ...(matchedCampaign.ad_name ? { ad_set: matchedCampaign.ad_name } : {}),
              } : {}),
            }).eq("id", leadId);

            // Close the entire previous service cycle before redistributing.
            // Keeping an old FIRST_MESSAGE_SENT as "done" makes
            // auto_distribute_lead treat the reactivated lead as already
            // contacted and return without assigning a broker.
            await supabase.from("lead_tasks")
              .update({ status: "cancelled", updated_at: new Date().toISOString() })
              .eq("lead_id", leadId)
              .neq("status", "cancelled");

            // Deactivate old assignments
            await supabase.from("lead_assignments")
              .update({ active: false })
              .eq("lead_id", leadId)
              .eq("active", true);

            // Audit reactivation
            await supabase.from("audit_events").insert({
              user_id: null,
              lead_id: leadId,
              action: "LEAD_REACTIVATED_WHATSAPP",
              metadata: {
                previous_status: "perdido",
                new_message: (extracted.message_text ?? "").substring(0, 200),
                phone: extracted.phone,
                push_name: extracted.push_name,
              },
            });

            // Auto-distribute
            const { data: distResult, error: distError } = await supabase.rpc("auto_distribute_lead", {
              p_lead_id: leadId,
            });
            if (distError) {
              console.warn("[zapi-webhook] reactivation auto-distribute error:", distError.message);
            } else {
              const dist = distResult as any;
              if (dist?.success) {
                console.log(`[zapi-webhook] Reactivated lead ${leadId} distributed to ${dist.assigned_to}`);
                await supabase.from("whatsapp_conversations")
                  .update({ lead_id: leadId, assigned_to: dist.assigned_to })
                  .eq("id", conversationId);
              } else {
                console.log(`[zapi-webhook] Reactivation distribute returned: ${dist?.message ?? "no corretor"}`);
                await supabase.from("whatsapp_conversations")
                  .update({ lead_id: leadId })
                  .eq("id", conversationId);
              }
            }
          } else {
            // ── Normal existing lead update (non-lost) ────────────────────
            const updateFields: any = {
              whatsapp_remote_jid: extracted.remote_jid,
              whatsapp_instance: instanceName,
              source_channel: "whatsapp",
            };
            if (tags.length > 0) updateFields.lead_tags = tags;
            // Only set campaign if the lead doesn't already have one (avoid overwriting catalog/form campaigns)
            if (matchedCampaign && !existingLead.campaign) {
              updateFields.campaign = matchedCampaign.campaign_name || matchedCampaign.label;
              if (matchedCampaign.ad_name) updateFields.ad_set = matchedCampaign.ad_name;
            }
            await supabase.from("leads").update(updateFields).eq("id", leadId);

            // Link conversation to existing lead
            const convUpdate: any = { lead_id: leadId };
            if (existingLead.assigned_to) {
              convUpdate.assigned_to = existingLead.assigned_to;
            }
            if (matchedCampaign) {
              convUpdate.source_context = {
                campaign_tag_id: matchedCampaign.id,
                campaign_label: matchedCampaign.label,
                campaign_name: matchedCampaign.campaign_name,
                ad_name: matchedCampaign.ad_name,
                ad_platform: matchedCampaign.ad_platform ?? "meta",
                matched_text: (extracted.message_text ?? "").substring(0, 200),
              };
            }
            await supabase.from("whatsapp_conversations").update(convUpdate).eq("id", conversationId);
          }
        } else {
          const leadName = extracted.push_name || `Lead WhatsApp ${(extracted.phone ?? "").slice(-4)}`;

          const leadInsert: any = {
              name: leadName,
              phone: extracted.phone,
              source: "whatsapp",
              source_channel: "whatsapp",
              whatsapp_remote_jid: extracted.remote_jid,
              whatsapp_instance: instanceName,
              first_message: (extracted.message_text ?? "").substring(0, 500),
              lead_tags: tags,
              notes: `Origem: WhatsApp\nPrimeira mensagem: ${(extracted.message_text ?? "").substring(0, 300)}`,
              status: "novo",
              assigned_to: null,
            };
          if (matchedCampaign) {
            leadInsert.campaign = matchedCampaign.campaign_name || matchedCampaign.label;
            if (matchedCampaign.ad_name) leadInsert.ad_set = matchedCampaign.ad_name;
            leadInsert.source_channel = matchedCampaign.ad_platform === "google" ? "google_ads" : "whatsapp";
          }

          const { data: newLead, error: leadError } = await supabase
            .from("leads")
            .insert(leadInsert)
            .select("id")
            .single();

          if (leadError) {
            console.error("[zapi-webhook] lead insert error:", leadError);
            return new Response(JSON.stringify({ ok: true, error: "lead_insert_failed" }), {
              status: 200,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }

          leadId = newLead.id;

          await supabase.from("audit_events").insert({
            user_id: null,
            lead_id: leadId,
            action: "WHATSAPP_LEAD_CREATED",
            metadata: {
              instance_name: instanceName,
              remote_jid: extracted.remote_jid,
              phone: extracted.phone,
              push_name: extracted.push_name,
              first_message: (extracted.message_text ?? "").substring(0, 200),
              tags,
            },
          });

          if (tags.length > 0) {
            await supabase.from("audit_events").insert({
              user_id: null,
              lead_id: leadId,
              action: "WHATSAPP_LEAD_TAGGED",
              metadata: { tags, message_text: (extracted.message_text ?? "").substring(0, 200) },
            });
          }

          // Campaign matched audit event
          if (matchedCampaign) {
            await supabase.from("audit_events").insert({
              user_id: null,
              lead_id: leadId,
              action: "WHATSAPP_CAMPAIGN_MATCHED",
              metadata: {
                campaign_tag_id: matchedCampaign.id,
                campaign_label: matchedCampaign.label,
                campaign_name: matchedCampaign.campaign_name,
                ad_name: matchedCampaign.ad_name,
                ad_platform: matchedCampaign.ad_platform ?? "meta",
                matched_text: (extracted.message_text ?? "").substring(0, 200),
              },
            });
          }

          const sourceContext = matchedCampaign ? {
            campaign_tag_id: matchedCampaign.id,
            campaign_label: matchedCampaign.label,
            campaign_name: matchedCampaign.campaign_name,
            ad_name: matchedCampaign.ad_name,
            ad_platform: matchedCampaign.ad_platform ?? "meta",
            matched_text: (extracted.message_text ?? "").substring(0, 200),
          } : undefined;

          // Locação precisa ser classificada antes de qualquer tentativa de distribuição.
          // Assim o gatilho de atribuição nunca notifica um corretor de vendas por engano.
          const isRentalLead = isCurrentRentalIntent(extracted.message_text, tags);
          if (isRentalLead) {
            await supabase.from("leads").update({
              status: "perdido",
              objection: "Interesse em locação",
              lead_category: "locacao",
              updated_at: new Date().toISOString(),
            }).eq("id", leadId);

            await supabase.from("audit_events").insert({
              user_id: null,
              lead_id: leadId,
              action: "LEAD_RENTAL_AUTO_REDIRECTED",
              metadata: {
                source: "whatsapp",
                reason: "rental_keyword_before_distribution",
                message_text: (extracted.message_text ?? "").substring(0, 200),
              },
            });

            const convUpdate: any = { lead_id: leadId };
            if (sourceContext) convUpdate.source_context = sourceContext;
            await supabase.from("whatsapp_conversations").update(convUpdate).eq("id", conversationId);
            console.log(`[zapi-webhook] Rental lead ${leadId} classified before distribution`);
          }

          // ── LID leads: do NOT distribute, hold for admin phone resolution ──
          if (isRentalLead) {
            // Já classificado acima; não entra na roleta de vendas.
          } else if (!extracted.phone) {
            console.log(`[zapi-webhook] LID lead created without phone — skipping distribution, pending admin resolution: ${leadId}`);
            await supabase.from("audit_events").insert({
              user_id: null,
              lead_id: leadId,
              action: "LEAD_PENDING_PHONE",
              metadata: {
                reason: "lid_no_phone",
                remote_jid: extracted.remote_jid,
                push_name: extracted.push_name,
              },
            });
            const convUpdate: any = { lead_id: leadId };
            if (sourceContext) convUpdate.source_context = sourceContext;
            await supabase.from("whatsapp_conversations").update(convUpdate).eq("id", conversationId);
          } else {
            // Pré-distribuição: tenta achar corretor responsável no Imoview
            let preAssignedTo: string | null = null;
            try {
              const _supabaseUrl = Deno.env.get("SUPABASE_URL")!;
              const _serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
              const preRes = await fetch(`${_supabaseUrl}/functions/v1/imoview-pre-distribute`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${_serviceKey}` },
                body: JSON.stringify({ lead_id: leadId, phone: extracted.phone }),
              });
              const preJson: any = await preRes.json().catch(() => ({}));
              if (preJson?.assigned) {
                preAssignedTo = preJson.assigned_to;
                console.log(`[zapi-webhook] Imoview pré-distribuição: lead ${leadId} → ${preJson.assigned_name}`);
                const convUpdate: any = { lead_id: leadId, assigned_to: preAssignedTo };
                if (sourceContext) convUpdate.source_context = sourceContext;
                await supabase.from("whatsapp_conversations").update(convUpdate).eq("id", conversationId);
              } else {
                console.log(`[zapi-webhook] Imoview pré-distribuição skip: ${preJson?.reason ?? 'unknown'}`);
              }
            } catch (preErr) {
              console.warn("[zapi-webhook] Imoview pre-distribute call failed:", preErr);
            }

            let distResult: any = preAssignedTo ? { success: true, assigned_to: preAssignedTo, via: "imoview_lookup" } : null;
            let distError: any = null;
            if (!preAssignedTo) {
              // Distribute lead (has real phone)
              const r = await supabase.rpc("auto_distribute_lead", {
                p_lead_id: leadId,
              });
              distResult = r.data;
              distError = r.error;
            }

            if (distError) {
              console.warn("[zapi-webhook] auto_distribute error:", distError.message);
            } else {
              const dist = distResult as any;
              if (dist?.success) {
                const convUpdate: any = {
                  lead_id: leadId,
                  assigned_to: dist.assigned_to,
                };
                if (sourceContext) convUpdate.source_context = sourceContext;
                await supabase.from("whatsapp_conversations").update(convUpdate).eq("id", conversationId);

                await supabase.from("audit_events").insert({
                  user_id: dist.assigned_to,
                  lead_id: leadId,
                  action: "WHATSAPP_LEAD_DISTRIBUTED",
                  metadata: {
                    instance_name: instanceName,
                    assigned_to: dist.assigned_to,
                    distribution_mode: "random",
                  },
                });
              } else {
                const convUpdate: any = { lead_id: leadId };
                if (sourceContext) convUpdate.source_context = sourceContext;
                await supabase.from("whatsapp_conversations").update(convUpdate).eq("id", conversationId);
              }
            }
          }
        }

        // Update message with lead_id
        await supabase.from("whatsapp_messages")
          .update({ lead_id: leadId, processed: true })
          .eq("id", savedMsg.id);

        // Update conversation tags
        if (tags.length > 0) {
          await supabase.from("whatsapp_conversations")
            .update({ tags })
            .eq("id", conversationId);
        }

      } catch (err) {
        console.error("[zapi-webhook] lead processing error:", err);
      }
    } else if (!extracted.from_me) {
      // For subsequent (non-first) inbound messages
      let resolvedLeadId = existingConv?.lead_id ?? null;

      // Fallback: if conversation has no lead_id, try to find it from previous messages
      if (!resolvedLeadId) {
        const { data: linkedMsg } = await supabase
          .from("whatsapp_messages")
          .select("lead_id")
          .eq("remote_jid", extracted.remote_jid)
          .eq("instance_name", instanceName)
          .not("lead_id", "is", null)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (linkedMsg?.lead_id) {
          resolvedLeadId = linkedMsg.lead_id;
          // Fix the orphaned conversation
          await supabase.from("whatsapp_conversations")
            .update({ lead_id: resolvedLeadId })
            .eq("id", conversationId);
          console.log(`[zapi-webhook] Fixed orphaned conversation ${conversationId} → lead ${resolvedLeadId}`);
        }
      }

      // Fallback 2: try matching by phone on leads table
      if (!resolvedLeadId && extracted.phone) {
        const cleanDigits = extracted.phone.replace(/\D/g, "");
        let normalizedPhone = cleanDigits;
        if (normalizedPhone.length >= 12 && normalizedPhone.startsWith("55")) {
          normalizedPhone = normalizedPhone.slice(2);
        }
        const phoneVariants = [extracted.phone, normalizedPhone, `55${normalizedPhone}`];
        const phoneFilter = phoneVariants.map(p => `phone.eq.${p}`).join(",");

        const { data: phoneLead } = await supabase
          .from("leads")
          .select("id")
          .or(phoneFilter)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (phoneLead) {
          resolvedLeadId = phoneLead.id;
          await supabase.from("whatsapp_conversations")
            .update({ lead_id: resolvedLeadId })
            .eq("id", conversationId);
          console.log(`[zapi-webhook] Resolved orphaned conversation via phone → lead ${resolvedLeadId}`);
        }
      }

      if (resolvedLeadId) {
        // Link message to lead
        await supabase.from("whatsapp_messages")
          .update({ lead_id: resolvedLeadId })
          .eq("id", savedMsg.id);

        // ── REACTIVATE lost leads on ANY subsequent inbound message ──────
        // (não apenas na primeira mensagem da conversa)
        {
          const { data: lostLead } = await supabase
            .from("leads")
            .select("id, status")
            .eq("id", resolvedLeadId)
            .eq("status", "perdido")
            .maybeSingle();

          if (lostLead) {
            console.log(`[zapi-webhook] Lead ${resolvedLeadId} 'perdido' recebeu nova mensagem — reativando e redistribuindo`);

            const msgText = extracted.message_text ?? "";
            const reactivationIsRental = isCurrentRentalIntent(msgText);
            const codeMatch = msgText.match(/im[oó]vel[:\s]*(\d{4,6})/i);
            const newPropertyCode = codeMatch?.[1] ?? null;

            await supabase.from("leads").update({
              status: "novo",
              assigned_to: null,
              first_contact_at: null,
              lead_category: reactivationIsRental ? "locacao" : null,
              objection: reactivationIsRental ? "Interesse em locação" : null,
              property_code: newPropertyCode,
              whatsapp_remote_jid: extracted.remote_jid,
              whatsapp_instance: instanceName,
              source_channel: "whatsapp",
              first_message: msgText.substring(0, 500),
              updated_at: new Date().toISOString(),
            }).eq("id", resolvedLeadId);

            await supabase.from("lead_tasks")
              .update({ status: "cancelled", updated_at: new Date().toISOString() })
              .eq("lead_id", resolvedLeadId)
              .neq("status", "cancelled");

            await supabase.from("lead_assignments")
              .update({ active: false })
              .eq("lead_id", resolvedLeadId)
              .eq("active", true);

            await supabase.from("audit_events").insert({
              user_id: null,
              lead_id: resolvedLeadId,
              action: "LEAD_REACTIVATED_WHATSAPP",
              metadata: {
                previous_status: "perdido",
                trigger: "subsequent_message",
                new_message: msgText.substring(0, 200),
                phone: extracted.phone,
                push_name: extracted.push_name,
              },
            });

            if (!reactivationIsRental) {
              const { data: distResult, error: distError } = await supabase.rpc("auto_distribute_lead", {
                p_lead_id: resolvedLeadId,
              });
              if (distError) {
                console.warn("[zapi-webhook] reativação (subsequente) erro na distribuição:", distError.message);
              } else {
                const dist = distResult as any;
                if (dist?.success) {
                  console.log(`[zapi-webhook] Lead reativado ${resolvedLeadId} distribuído para ${dist.assigned_to}`);
                  await supabase.from("whatsapp_conversations")
                    .update({ assigned_to: dist.assigned_to, status: "novo" })
                    .eq("id", conversationId);
                }
              }
            }
          }
        }


        // ── LID phone resolution on subsequent messages too ──
        if (extracted.phone) {
          const { data: linkedLead } = await supabase
            .from("leads")
            .select("id, phone, assigned_to, status")
            .eq("id", resolvedLeadId)
            .maybeSingle();

          if (linkedLead && (!linkedLead.phone || /\d+@lid/i.test(linkedLead.phone) || linkedLead.phone === "")) {
            console.log(`[zapi-webhook] LID resolved on subsequent msg! Updating lead ${linkedLead.id} phone to ${extracted.phone}`);
            await supabase.from("leads")
              .update({ phone: extracted.phone, updated_at: new Date().toISOString() })
              .eq("id", linkedLead.id);

            // Update conversation phone too
            await supabase.from("whatsapp_conversations")
              .update({ phone: extracted.phone })
              .eq("id", conversationId);

            // Auto-distribute if lead is still unassigned
            if (!linkedLead.assigned_to && linkedLead.status === "novo") {
              console.log(`[zapi-webhook] LID resolved on subsequent msg — triggering auto_distribute for lead ${linkedLead.id}`);
              const { data: distResult, error: distError } = await supabase.rpc("auto_distribute_lead", {
                p_lead_id: linkedLead.id,
              });
              if (distError) {
                console.warn("[zapi-webhook] LID subsequent auto-distribute error:", distError.message);
              } else {
                const dist = distResult as any;
                if (dist?.success) {
                  console.log(`[zapi-webhook] LID subsequent lead ${linkedLead.id} distributed to ${dist.assigned_to}`);
                  await supabase.from("whatsapp_conversations")
                    .update({ assigned_to: dist.assigned_to })
                    .eq("id", conversationId);
                }
              }
            }
          }
        }

        // ── Notify assigned agent about lead re-contact ──────────────────
        {
          const { data: leadForNotify } = await supabase
            .from("leads")
            .select("id, name, assigned_to, status")
            .eq("id", resolvedLeadId)
            .maybeSingle();

          if (
            leadForNotify?.assigned_to &&
            ["novo", "em_atendimento", "qualificado", "proposta"].includes(leadForNotify.status)
          ) {
            // Evita duplicar o aviso quando o lead acabou de ser distribuído
            const { data: lastAssign } = await supabase
              .from("lead_assignments")
              .select("assigned_at")
              .eq("lead_id", resolvedLeadId)
              .eq("user_id", leadForNotify.assigned_to)
              .eq("active", true)
              .order("assigned_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            const justAssigned =
              lastAssign?.assigned_at &&
              Date.now() - new Date(lastAssign.assigned_at).getTime() < 3 * 60 * 1000;

            const leadFirstName = leadForNotify.name?.trim().split(/\s+/)[0] ?? "Lead";
            if (!justAssigned) {
            console.log(`[zapi-webhook] Lead ${resolvedLeadId} (${leadFirstName}) re-contacted — notifying agent ${leadForNotify.assigned_to}`);

            // Push notification (fire & forget)
            const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
            const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
            fetch(`${supabaseUrl}/functions/v1/send-push`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${serviceKey}`,
              },
              body: JSON.stringify({
                user_id: leadForNotify.assigned_to,
                title: `📩 ${leadFirstName} mandou mensagem!`,
                body: "Verifique a timeline do lead para atualizações.",
                url: `/?leadId=${resolvedLeadId}`,
                tag: `lead-recontact-${resolvedLeadId}`,
              }),
            }).catch((err) => console.warn("[zapi-webhook] push re-contact error:", err));

            // WhatsApp notification to agent (fire & forget)
            fetch(`${supabaseUrl}/functions/v1/notify-agent-whatsapp`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${serviceKey}`,
              },
              body: JSON.stringify({
                user_id: leadForNotify.assigned_to,
                lead_name: leadFirstName,
                lead_source: "re-contact",
                custom_message: `📩 *${leadFirstName}* entrou em contato novamente!\nVerifique a timeline do lead no Pulse para ver a atualização.`,
              }),
            }).catch((err) => console.warn("[zapi-webhook] whatsapp re-contact error:", err));

            // Audit event
            await supabase.from("audit_events").insert({
              user_id: leadForNotify.assigned_to,
              lead_id: resolvedLeadId,
              action: "LEAD_RECONTACT_NOTIFIED",
              metadata: {
                agent_id: leadForNotify.assigned_to,
                lead_status: leadForNotify.status,
                message_preview: (extracted.message_text ?? "").substring(0, 100),
              },
            });
            }
          }
        }

        // Update lead tags from subsequent messages
        const { data: tagRules } = await supabase
          .from("whatsapp_tag_rules")
          .select("contains_any, add_tags")
          .eq("is_active", true)
          .order("priority", { ascending: true });

        const newTags = inferLeadTags(extracted.message_text, tagRules ?? []);
        if (newTags.length > 0) {
          const { data: currentLead } = await supabase
            .from("leads")
            .select("lead_tags")
            .eq("id", resolvedLeadId)
            .maybeSingle();

          const existingTags: string[] = (currentLead?.lead_tags as string[]) ?? [];
          const mergedTags = [...new Set([...existingTags, ...newTags])];

          if (mergedTags.length > existingTags.length) {
            await supabase.from("leads")
              .update({ lead_tags: mergedTags, updated_at: new Date().toISOString() })
              .eq("id", resolvedLeadId);
            console.log(`[zapi-webhook] Updated tags for lead ${resolvedLeadId}: +${newTags.join(",")}`);
          }
        }
      }
    }
    // 5. AI Lead Analysis (for inbound messages with text, image, or audio)
    // ── OPTIMIZATION: Filter irrelevant messages to save AI credits ──
    const IRRELEVANT_PATTERNS = /^(ok|sim|não|nao|oi|olá|ola|obrigad[oa]|valeu|blz|beleza|td bem|tudo bem|bom dia|boa tarde|boa noite|kkk+|haha+|rs+|👍|👏|🙏|😊|😂|🤣|❤️|😍|✅|🤝|💪|😀|😁|😅|😉|🙌|😄|😃|👌|🎉|🔥|🥰|😘|🤗|😭|💯|🫡)$/i;

    const trimmedText = extracted.message_text?.trim() ?? "";
    const isIrrelevantText = trimmedText.length < 5 || IRRELEVANT_PATTERNS.test(trimmedText);
    
    const hasAnalyzableContent = 
      (extracted.message_text && !isIrrelevantText) ||
      extracted.image_url ||
      extracted.audio_url;

    if (!extracted.from_me && hasAnalyzableContent) {
      try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

        // Find lead_id from conversation
        let aiLeadId: string | null = null;
        const { data: conv } = await supabase
          .from("whatsapp_conversations")
          .select("lead_id")
          .eq("id", conversationId)
          .maybeSingle();
        aiLeadId = conv?.lead_id ?? null;

        // ── OPTIMIZATION: Debounce — skip if this lead was analyzed in the last 3 minutes ──
        let skipAnalysis = false;
        if (aiLeadId) {
          const { data: recentAnalysis } = await supabase
            .from("audit_events")
            .select("created_at")
            .eq("lead_id", aiLeadId)
            .eq("action", "AI_ANALYSIS_COMPLETED")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (recentAnalysis) {
            const lastAnalysisAge = Date.now() - new Date(recentAnalysis.created_at).getTime();
            const DEBOUNCE_MS = 3 * 60 * 1000; // 3 minutes
            if (lastAnalysisAge < DEBOUNCE_MS) {
              skipAnalysis = true;
              console.log(`[zapi-webhook] AI analysis skipped (debounce) for lead ${aiLeadId} — last analysis ${Math.round(lastAnalysisAge / 1000)}s ago`);
            }
          }
        }

        if (!skipAnalysis) {
          // Fire and forget - don't block the webhook response
          fetch(`${supabaseUrl}/functions/v1/ai-lead-analyzer`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${serviceKey}`,
            },
            body: JSON.stringify({
              message_text: extracted.message_text,
              push_name: extracted.push_name,
              phone: extracted.phone,
              lead_id: aiLeadId,
              image_url: extracted.image_url,
              audio_url: extracted.audio_url,
            }),
          }).catch((err) => {
            console.warn("[zapi-webhook] ai-lead-analyzer call failed:", err);
          });

          console.log(`[zapi-webhook] AI analysis triggered for lead: ${aiLeadId} (type: ${extracted.message_type})`);
        }
      } catch (err) {
        console.warn("[zapi-webhook] AI analysis trigger error:", err);
      }
    } else if (!extracted.from_me && !hasAnalyzableContent && trimmedText.length > 0) {
      console.log(`[zapi-webhook] AI analysis skipped (irrelevant): "${trimmedText.slice(0, 30)}"`);
    }

    // 6. Send auto-reply (for all inbound messages — LID or with phone)
    if (!extracted.from_me) {
      // Resolve lead_id for the scheduled message
      let replyLeadId: string | null = null;
      if (existingConv?.lead_id) {
        replyLeadId = existingConv.lead_id;
      } else {
        const { data: convForReply } = await supabase
          .from("whatsapp_conversations")
          .select("lead_id, phone")
          .eq("id", conversationId)
          .maybeSingle();
        replyLeadId = convForReply?.lead_id ?? null;
      }
      // For LID conversations without phone, try multiple fallbacks:
      // 1. extracted.phone (from raw message)
      // 2. payload.phone (from webhook body)
      // 3. existingConv.phone (from conversation record)
      // 4. Fresh query on conversation record
      let replyPhone = extracted.phone ?? (payload.phone ? String(payload.phone).replace(/\D/g, "") : null);
      if (!replyPhone && existingConv?.phone) {
        replyPhone = existingConv.phone;
      }
      if (!replyPhone) {
        const { data: convPhone } = await supabase
          .from("whatsapp_conversations")
          .select("phone")
          .eq("id", conversationId)
          .maybeSingle();
        if (convPhone?.phone) replyPhone = convPhone.phone;
      }
      if (replyPhone) {
        await sendAutoReply(supabase, instanceName, replyPhone, extracted.remote_jid, extracted.message_text, isFirstInbound, replyLeadId);
      } else {
        console.log(`[zapi-webhook] auto-reply skipped: no phone available for LID ${extracted.remote_jid}`);
      }
    }

    // 6. Mark message as processed
    await supabase.from("whatsapp_messages")
      .update({ processed: true })
      .eq("id", savedMsg.id);

    return new Response(JSON.stringify({ ok: true, message_id: extracted.message_id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal error";
    console.error("[zapi-webhook] fatal error:", message);
    return new Response(JSON.stringify({ ok: true, error: message }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
