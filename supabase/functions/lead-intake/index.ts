import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Match a GreatPages mapping by page_id (with type coercion) then url_pattern (longest first).
function matchGpMapping(mappings: any[], gpPageId: string | null, gpUrl: string | null): any | null {
  if (!mappings || mappings.length === 0) return null;
  // Priority 1: exact page_id match (coerce both to string for safe comparison)
  if (gpPageId) {
    const pidStr = String(gpPageId).replace(/\.0+$/, "");
    const found = mappings.find((m: any) => m.page_id && String(m.page_id) === pidStr);
    if (found) return found;
  }
  // Priority 2: url_pattern match — sort by pattern length DESC so specific patterns win
  if (gpUrl) {
    const byLength = [...mappings]
      .filter((m: any) => m.url_pattern)
      .sort((a: any, b: any) => (b.url_pattern?.length ?? 0) - (a.url_pattern?.length ?? 0));
    const found = byLength.find((m: any) => gpUrl.includes(m.url_pattern));
    if (found) return found;
  }
  return null;
}

// Normalize all known field name variants to our internal schema.
function normalizeBody(raw: Record<string, unknown>): Record<string, unknown> {
  const get = (...keys: string[]) => {
    for (const k of keys) {
      if (raw[k] !== undefined && raw[k] !== null && raw[k] !== "") return raw[k];
    }
    return undefined;
  };

  return {
    name: get("Nome_Completo", "nome_completo", "full_name", "name", "first_name", "nome", "Nome"),
    phone: get("WhatsApp", "whatsapp", "phone", "telefone", "Phone", "Telefone", "celular", "Celular", "fone"),
    email: get("Seu_melhor_e-mail", "seu_melhor_email", "seu_melhor_e_mail", "email", "Email", "e-mail", "e_mail"),
    source: get("source", "Referral_Source", "origem") ?? "landing_page",
    campaign: get("campaign", "campanha", "UTM_Campaign", "utm_campaign"),
    ad_set: get("ad_set", "conjunto", "utm_content"),
    cpl: get("cpl"),
    property_code: get("property_code", "codigo_imovel", "imovel"),
    region: get("region", "Qual_cidade_te_interessa_mais", "Cidade_do_usuario", "Regiao_do_usuario", "cidade", "regiao"),
    price_range: get("price_range", "Quanto_voce_pretende_Investir", "Quanto_voce_pretende_Investir_Opcional", "investimento"),
    notes: get("notes", "O_que_voce_procura", "obs", "observacao"),
    utm_source: get("UTM_Source", "utm_source"),
    utm_medium: get("UTM_Medium", "utm_medium"),
    utm_campaign: get("UTM_Campaign", "utm_campaign"),
    _gp_url: get("URL", "url"),
    _gp_page_id: get("Id_da_pagina"),
    _gp_form_id: get("Id_do_formulario"),
    _gp_device: get("Dispositivo"),
    _gp_ip: get("IP_do_usuario"),
    _gp_country: get("Pais_do_usuario"),
    _gp_utm_id: get("UTM_Id", "utm_id"),
    page_url: get("page_url", "Page_URL", "pageUrl", "pagina", "url_pagina"),
    referrer: get("referrer", "Referrer", "referrer_url"),
    property_name: get("property_name", "nome_imovel", "titulo_imovel"),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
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

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let rawBody: Record<string, unknown>;

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      const params = new URLSearchParams(text);
      rawBody = Object.fromEntries(params.entries());
    } else {
      rawBody = await req.json();
    }

    const body = normalizeBody(rawBody);
    const { name, phone, email, source } = body;

    if (!name || typeof name !== "string" || (name as string).trim().length === 0) {
      console.warn("[lead-intake] missing name. raw keys:", Object.keys(rawBody).join(", "));
      return new Response(JSON.stringify({ error: "Campo 'name' é obrigatório" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!phone && !email) {
      return new Response(
        JSON.stringify({ error: "Informe pelo menos 'phone' (WhatsApp) ou 'email'" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } }
    );

    // Normalize phone: strip non-digits, then strip leading "55" country code for BR numbers
    let cleanPhone = typeof phone === "string" ? (phone as string).replace(/\D/g, "") : null;
    if (cleanPhone && cleanPhone.length >= 12 && cleanPhone.startsWith("55")) {
      cleanPhone = cleanPhone.slice(2); // Remove country code 55
    }
    // Also strip leading "0" (some forms send 047...)
    if (cleanPhone && cleanPhone.length >= 11 && cleanPhone.startsWith("0")) {
      cleanPhone = cleanPhone.slice(1);
    }

    // Check phone blacklist (check both with and without 55 prefix)
    if (cleanPhone) {
      const { data: blocked } = await supabase
        .from("phone_blacklist")
        .select("id")
        .or(`phone.eq.${cleanPhone},phone.eq.55${cleanPhone}`)
        .maybeSingle();
      if (blocked) {
        console.log(`[lead-intake] Blocked blacklisted number: ${cleanPhone}`);
        return new Response(JSON.stringify({ ok: true, skipped: "blacklisted" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Deduplication: email or normalized phone (last 6 digits) in last 30 days
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    // Extract last 6 digits for fuzzy phone matching
    const lastSix = cleanPhone && cleanPhone.length >= 6 ? cleanPhone.slice(-6) : null;

    // Build phone variants for exact matching (with and without 55 prefix)
    const phoneVariants = cleanPhone ? [cleanPhone, `55${cleanPhone}`] : [];

    // First try exact match, then fall back to last-6-digits match
    let existing: any = null;

    // Step 1: Exact match (email or phone variants) — skip perdido leads (they get a new card)
    {
      let dupQuery = supabase
        .from("leads")
        .select("id, name, email, phone, status, assigned_to, created_at")
        .gte("created_at", thirtyDaysAgo.toISOString())
        .neq("status", "perdido");

      if (email && phoneVariants.length > 0) {
        const phoneFilter = phoneVariants.map(p => `phone.eq.${p}`).join(",");
        dupQuery = dupQuery.or(`email.eq.${email},${phoneFilter}`);
      } else if (email) {
        dupQuery = dupQuery.eq("email", email as string);
      } else if (phoneVariants.length > 0) {
        dupQuery = dupQuery.or(phoneVariants.map(p => `phone.eq.${p}`).join(","));
      } else {
        dupQuery = dupQuery.eq("phone", phone as string);
      }

      const { data } = await dupQuery.limit(1);
      if (data && data.length > 0) existing = data[0];
    }

    // Step 2: If no exact match, try matching by last 6 digits of phone + same name
    if (!existing && lastSix) {
      const { data: candidates } = await supabase
        .from("leads")
        .select("id, name, email, phone, status, assigned_to, created_at")
        .gte("created_at", thirtyDaysAgo.toISOString())
        .neq("status", "perdido")
        .like("phone", `%${lastSix}`);

      if (candidates && candidates.length > 0) {
        // Match by last 6 digits — pick the first one (most common case is 1 match)
        existing = candidates[0];
        console.log(`[lead-intake] dedup matched by last 6 digits (${lastSix}): lead ${existing.id}, phone ${existing.phone}`);
      }
    }

    // Step 3: If still no match, check ALL-TIME leads with active broker by phone
    // This catches leads imported from Imoview that are older than 30 days
    if (!existing && (phoneVariants.length > 0 || lastSix)) {
      let allTimeQuery = supabase
        .from("leads")
        .select("id, name, email, phone, status, assigned_to, created_at")
        .not("assigned_to", "is", null)
        .neq("status", "perdido");

      if (phoneVariants.length > 0) {
        allTimeQuery = allTimeQuery.or(phoneVariants.map(p => `phone.eq.${p}`).join(","));
      } else if (lastSix) {
        allTimeQuery = allTimeQuery.like("phone", `%${lastSix}`);
      }

      const { data: allTimeMatches } = await allTimeQuery.limit(1);
      if (allTimeMatches && allTimeMatches.length > 0) {
        existing = allTimeMatches[0];
        console.log(`[lead-intake] dedup matched ALL-TIME lead with active broker: ${existing.id}, assigned_to: ${existing.assigned_to}, phone: ${existing.phone}`);
      }
    }

    // Step 4: Fuzzy match by first name within a short window (30 min)
    // Handles the case where the same person submits multiple forms with mistyped phones.
    if (!existing && typeof name === "string" && name.trim().length >= 3) {
      const firstName = name.trim().split(/\s+/)[0].toLowerCase();
      if (firstName.length >= 3) {
        const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
        const { data: nameMatches } = await supabase
          .from("leads")
          .select("id, name, email, phone, status, assigned_to, created_at")
          .gte("created_at", thirtyMinAgo)
          .neq("status", "perdido")
          .ilike("name", `${firstName}%`)
          .limit(5);
        if (nameMatches && nameMatches.length > 0) {
          // Prefer a match that already has a broker assigned
          existing = nameMatches.find((l: any) => l.assigned_to) ?? nameMatches[0];
          console.log(`[lead-intake] dedup matched by first name+window: ${existing.id} (${existing.name})`);
        }
      }
    }

    if (existing) {
      // Check if lead is lost or has a completed sale → redistribute as new
      const shouldRedistribute = existing.status === "perdido";
      let hasSale = false;
      if (!shouldRedistribute) {
        const { data: saleData } = await supabase
          .from("sales")
          .select("id")
          .eq("lead_id", existing.id)
          .limit(1);
        hasSale = !!(saleData && saleData.length > 0);
      }

      if (shouldRedistribute || hasSale) {
        // Reset lead to "novo" and redistribute
        console.log(`[lead-intake] dedup lead ${existing.id} is ${shouldRedistribute ? 'perdido' : 'has sale'} → redistributing`);

        // Resolve GreatPages mapping for property_code/campaign
        let resolvedPropertyCode = (body.property_code as string) ?? null;
        let resolvedCampaign     = (body.campaign as string)      ?? null;
        let resolvedSource       = (source as string)             ?? "landing_page";
        const gpPageId  = (body._gp_page_id as string) ?? null;
        const gpUrl     = (body._gp_url as string)     ?? null;

        if (gpPageId || gpUrl) {
          const { data: mappings } = await supabase
            .from("greatpages_mappings")
            .select("*")
            .eq("active", true);
          if (mappings && mappings.length > 0) {
            const matched = matchGpMapping(mappings, gpPageId, gpUrl);
            if (matched) {
              if (matched.property_code) resolvedPropertyCode = matched.property_code;
              if (matched.campaign)      resolvedCampaign     = matched.campaign;
              if (matched.source)        resolvedSource       = matched.source;
            }
          }
        }

        // ── RENTAL CHECK for reactivated leads ──
        let isReactivatedRental = false;
        if (resolvedPropertyCode) {
          const { data: propCheck } = await supabase
            .from("imoview_properties")
            .select("transaction_type")
            .eq("imoview_code", resolvedPropertyCode)
            .eq("status", "active")
            .limit(1)
            .maybeSingle();

          if (propCheck?.transaction_type === "Aluguel") {
            isReactivatedRental = true;
            console.log(`[lead-intake] Reactivated rental lead detected: property ${resolvedPropertyCode} is Aluguel. Lead: ${existing.id}`);
          }
        }

        if (isReactivatedRental) {
          // Check if rental notification was already sent recently (24h) to avoid duplicates
          const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
          const { data: recentRental } = await supabase
            .from("audit_events")
            .select("id")
            .eq("lead_id", existing.id)
            .eq("action", "LEAD_RENTAL_AUTO_REDIRECTED")
            .gte("created_at", oneDayAgo)
            .limit(1);

          if (recentRental && recentRental.length > 0) {
            console.log(`[lead-intake] Skipping duplicate rental notification for lead ${existing.id} — already sent within 24h`);
            return new Response(
              JSON.stringify({ lead_id: existing.id, deduplicated: true, rental: true, skipped_duplicate: true }),
              { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }

          // Mark as rental and send notification — do NOT distribute to sales
          await supabase.from("leads").update({
            status: "perdido",
            objection: "Interesse em locação",
            lead_category: "locacao",
            property_code: resolvedPropertyCode,
            source: resolvedSource,
            campaign: resolvedCampaign,
            updated_at: new Date().toISOString(),
          }).eq("id", existing.id);

          // Cancel pending tasks
          await supabase.from("lead_tasks")
            .update({ status: "cancelled", updated_at: new Date().toISOString() })
            .eq("lead_id", existing.id)
            .eq("status", "pending");

          // Deactivate assignments
          await supabase.from("lead_assignments")
            .update({ active: false })
            .eq("lead_id", existing.id)
            .eq("active", true);

          // Send rental WhatsApp notification
          const { data: rentalSettings } = await supabase
            .from("notification_settings")
            .select("value")
            .eq("key", "rental_notification")
            .maybeSingle();

          const rentalConfig = (rentalSettings?.value as Record<string, string>) ?? {};
          const targetPhone = rentalConfig.target_phone || Deno.env.get("DEFAULT_NOTIFY_PHONE") || "";
          const messageTemplate =
            rentalConfig.message_template ||
            "Lead com interesse em locação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}";

          const whatsappMessage = messageTemplate
            .replace("{name}", (name as string) || "—")
            .replace("{phone}", cleanPhone || (phone as string) || "—")
            .replace("{email}", (email as string) || "—");

          const { data: instance } = await supabase
            .from("whatsapp_instances")
            .select("zapi_instance_id, zapi_token, zapi_client_token")
            .eq("is_active", true)
            .limit(1)
            .maybeSingle();

          if (instance?.zapi_instance_id && instance?.zapi_token) {
            try {
              const zapiUrl = `https://api.z-api.io/instances/${instance.zapi_instance_id}/token/${instance.zapi_token}/send-text`;
              const zapiHeaders: Record<string, string> = { "Content-Type": "application/json" };
              if (instance.zapi_client_token) zapiHeaders["Client-Token"] = instance.zapi_client_token;
              await fetch(zapiUrl, { method: "POST", headers: zapiHeaders, body: JSON.stringify({ phone: targetPhone, message: whatsappMessage }) });
              console.log(`[lead-intake] Rental notification sent for reactivated lead ${existing.id}`);
            } catch (zapiErr) {
              console.warn("[lead-intake] Rental WhatsApp notification failed:", zapiErr);
            }
          }

          // Audit
          await supabase.from("audit_events").insert({
            user_id: null,
            lead_id: existing.id,
            action: "LEAD_RENTAL_AUTO_REDIRECTED",
            metadata: {
              property_code: resolvedPropertyCode,
              target_phone: targetPhone,
              source: resolvedSource,
              reactivated: true,
            },
          });

          // ★ Sync rental status to Imoview
          try {
            await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/imoview-sync-lead-update`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
              body: JSON.stringify({ action: "update_status", lead_id: existing.id }),
            });
            console.log(`[lead-intake] Rental status synced to Imoview for reactivated lead ${existing.id}`);
          } catch (syncErr) {
            console.warn("[lead-intake] Imoview rental sync failed:", syncErr);
          }

          return new Response(
            JSON.stringify({ lead_id: existing.id, deduplicated: false, reactivated: true, rental: true, distributed: false }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Update existing lead back to pool (non-rental)
        await supabase.from("leads").update({
          status: "novo",
          assigned_to: null,
          first_contact_at: null,
          lead_category: null,
          objection: null,
          source: resolvedSource,
          campaign: resolvedCampaign,
          property_code: resolvedPropertyCode,
          region: (body.region as string) ?? (existing.status === "perdido" ? null : undefined),
          updated_at: new Date().toISOString(),
        }).eq("id", existing.id);

        // Close the entire previous service cycle before redistributing.
        // An old completed FIRST_MESSAGE_SENT must not block the new cycle.
        await supabase.from("lead_tasks")
          .update({ status: "cancelled", updated_at: new Date().toISOString() })
          .eq("lead_id", existing.id)
          .neq("status", "cancelled");

        // Deactivate old assignments
        await supabase.from("lead_assignments")
          .update({ active: false })
          .eq("lead_id", existing.id)
          .eq("active", true);

        // Store form fields
        const formFields: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(rawBody)) {
          if (value !== null && value !== undefined && value !== "") formFields[key] = value;
        }

        await supabase.from("audit_events").insert({
          user_id: null,
          lead_id: existing.id,
          action: "INTAKE_REACTIVATED",
          metadata: {
            reason: hasSale ? "has_completed_sale" : "lead_was_lost",
            incoming_name: name,
            incoming_phone: phone,
            incoming_email: email,
            source: resolvedSource,
            campaign: resolvedCampaign,
            form_fields: formFields,
          },
        });

        // Auto-distribute
        const { data: distResult } = await supabase.rpc("auto_distribute_lead", { p_lead_id: existing.id });

        return new Response(
          JSON.stringify({
            lead_id: existing.id,
            deduplicated: false,
            reactivated: true,
            distributed: (distResult as any)?.success ?? false,
            assigned_to: (distResult as any)?.assigned_to ?? null,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Lead is active with a corretor → create a NEW_FORM_SUBMISSION task
      const formFields: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(rawBody)) {
        if (value !== null && value !== undefined && value !== "") formFields[key] = value;
      }

      await supabase.from("audit_events").insert({
        user_id: null,
        lead_id: existing.id,
        action: "INTAKE_DEDUPLICATED",
        metadata: {
          incoming_name: name,
          incoming_phone: phone,
          incoming_email: email,
          source: source ?? "webhook",
          raw_keys: Object.keys(rawBody),
          form_fields: formFields,
        },
      });

      // Create a pending task for the assigned corretor if lead has one
      if (existing.assigned_to) {
        // Resolve GP mapping for property info
        let newPropertyCode = (body.property_code as string) ?? null;
        let newCampaign     = (body.campaign as string)      ?? null;
        const gpPageId2 = (body._gp_page_id as string) ?? null;
        const gpUrl2    = (body._gp_url as string)     ?? null;
        if (gpPageId2 || gpUrl2) {
          const { data: mappings } = await supabase.from("greatpages_mappings").select("*").eq("active", true);
          if (mappings && mappings.length > 0) {
            const matched = matchGpMapping(mappings, gpPageId2, gpUrl2);
            if (matched) {
              if (matched.property_code) newPropertyCode = matched.property_code;
              if (matched.campaign) newCampaign = matched.campaign;
            }
          }
        }

        // Update lead profile with new form data (only non-empty fields)
        const leadUpdate: Record<string, any> = { updated_at: new Date().toISOString() };
        if (newPropertyCode) leadUpdate.property_code = newPropertyCode;
        if (newCampaign) leadUpdate.campaign = newCampaign;
        if (body.region) leadUpdate.region = body.region as string;
        if (body.price_range) leadUpdate.price_range = body.price_range as string;
        if (body.notes) leadUpdate.notes = body.notes as string;
        if (body.ad_set) leadUpdate.ad_set = body.ad_set as string;
        if (email && !existing.email) leadUpdate.email = (email as string).trim().toLowerCase();
        if (cleanPhone && !existing.phone) leadUpdate.phone = cleanPhone;
        const newSource = (source as string) ?? null;
        if (newSource && newSource !== "landing_page") leadUpdate.source = newSource;

        await supabase.from("leads").update(leadUpdate).eq("id", existing.id);

        await supabase.from("lead_tasks").insert({
          lead_id: existing.id,
          user_id: existing.assigned_to,
          task_type: "NEW_FORM_SUBMISSION",
          required_day_offset: 0,
          status: "pending",
          payload: {
            source: source ?? "webhook",
            property_code: newPropertyCode,
            campaign: newCampaign,
            region: (body.region as string) ?? null,
            price_range: (body.price_range as string) ?? null,
            notes: (body.notes as string) ?? null,
            form_url: (body._gp_url as string) ?? (body.page_url as string) ?? null,
          },
        });

        console.log(`[lead-intake] dedup lead ${existing.id} → updated profile + created NEW_FORM_SUBMISSION task for corretor ${existing.assigned_to}`);
      }

      return new Response(
        JSON.stringify({ lead_id: existing.id, deduplicated: true, task_created: !!existing.assigned_to }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Resolve GreatPages mapping (injects property_code / campaign) ──────────
    let resolvedPropertyCode = (body.property_code as string) ?? null;
    let resolvedCampaign     = (body.campaign as string)      ?? null;
    let resolvedSource       = (source as string)             ?? "landing_page";
    const incomingPropertyName = (body.property_name as string) ?? null;

    const gpPageId  = (body._gp_page_id as string) ?? null;
    const gpUrl     = (body._gp_url as string)     ?? null;

    let matchedGpMapping: any = null;
    if (gpPageId || gpUrl) {
      const { data: mappings } = await supabase
        .from("greatpages_mappings")
        .select("*")
        .eq("active", true);


      if (mappings && mappings.length > 0) {
        matchedGpMapping = matchGpMapping(mappings, gpPageId, gpUrl);

        if (matchedGpMapping) {
          if (matchedGpMapping.property_code) resolvedPropertyCode = matchedGpMapping.property_code;
          if (matchedGpMapping.campaign)      resolvedCampaign     = matchedGpMapping.campaign;
          if (matchedGpMapping.source)        resolvedSource       = matchedGpMapping.source;
          console.log("[lead-intake] GP mapping applied:", matchedGpMapping.label, "→ property:", resolvedPropertyCode, "campaign:", resolvedCampaign);
        }
      }
    }

    // ── Rental leads: check property transaction_type → send to rental dept, skip sales distribution ──
    let isRentalProperty = false;

    // Check 1: imoview_properties transaction_type
    if (resolvedPropertyCode) {
      const { data: propData } = await supabase
        .from("imoview_properties")
        .select("transaction_type")
        .eq("imoview_code", resolvedPropertyCode)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();

      if (propData?.transaction_type === "Aluguel") {
        isRentalProperty = true;
        console.log(`[lead-intake] Rental lead detected: property ${resolvedPropertyCode} is Aluguel. Name: ${name}`);
      }
    }

    // Check 2: GreatPages mapping transaction_type = 'Aluguel'
    if (!isRentalProperty && matchedGpMapping?.transaction_type === "Aluguel") {
      isRentalProperty = true;
      console.log(`[lead-intake] Rental lead detected via GP mapping: ${matchedGpMapping.label}. Name: ${name}`);
    }

    // Check 3: URL keywords for rental detection
    if (!isRentalProperty) {
      const urlsToCheck = [gpUrl, body.page_url as string].filter(Boolean).map(u => (u as string).toLowerCase());
      const rentalKeywords = ["alugu", "alugar", "locaca", "locação", "rent", "/aluguel", "para-alugar"];
      for (const url of urlsToCheck) {
        if (rentalKeywords.some(kw => url.includes(kw))) {
          isRentalProperty = true;
          console.log(`[lead-intake] Rental lead detected via URL keyword: ${url}. Name: ${name}`);
          break;
        }
      }
    }

    // Build auto-tags for LP leads
    const autoTags: string[] = [];
    // Merge incoming lead_tags from body (e.g. "CATALOG META ADS")
    const incomingTags = rawBody.lead_tags;
    if (Array.isArray(incomingTags)) {
      for (const t of incomingTags) {
        if (typeof t === "string" && t.trim()) autoTags.push(t.trim());
      }
    }
    if (gpPageId || gpUrl) {
      autoTags.push("landing-page");
      if (resolvedPropertyCode) autoTags.push(resolvedPropertyCode.toLowerCase().replace(/\s+/g, "-"));
      // Detect Google Ads traffic
      const refSource = (source as string) ?? "";
      const urlStr = (body._gp_url as string) ?? "";
      if (refSource.includes("google") || urlStr.includes("gad_source") || urlStr.includes("gclid")) {
        autoTags.push("google-ads");
      }
    }

    // Create new lead in pool
    const { data: newLead, error: insertError } = await supabase
      .from("leads")
      .insert({
        name: (name as string).trim(),
        phone: cleanPhone ?? (phone ? (phone as string).trim() : null),
        email: email ? (email as string).trim().toLowerCase() : null,
        source: resolvedSource,
        campaign: resolvedCampaign,
        ad_set: (body.ad_set as string) ?? null,
        cpl: body.cpl ? Number(body.cpl) : null,
        property_code: resolvedPropertyCode,
        region: (body.region as string) ?? null,
        price_range: (body.price_range as string) ?? null,
        notes: (body.notes as string) ?? null,
        status: "novo",
        assigned_to: null,
        lead_tags: autoTags.length > 0 ? autoTags : [],
        source_channel: autoTags.includes("google-ads") ? "google_ads" : null,
      })
      .select("id")
      .single();

    if (insertError) throw insertError;

    // Build raw form fields (all fields from the original form submission)
    const knownInternalKeys = new Set([
      "name", "phone", "email", "source", "campaign", "ad_set", "cpl",
      "property_code", "region", "price_range", "notes",
      "utm_source", "utm_medium", "utm_campaign",
      "_gp_url", "_gp_page_id", "_gp_form_id", "_gp_device", "_gp_ip", "_gp_country", "_gp_utm_id",
      "page_url", "referrer",
    ]);
    const formFields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rawBody)) {
      if (value !== null && value !== undefined && value !== "") {
        formFields[key] = value;
      }
    }

    // Audit event INTAKE_CREATED
    await supabase.from("audit_events").insert({
      user_id: null,
      lead_id: newLead.id,
      action: "INTAKE_CREATED",
      metadata: {
        source: source ?? "webhook",
        campaign: body.campaign ?? null,
        ad_set: body.ad_set ?? null,
        cpl: body.cpl ?? null,
        utm_source: body.utm_source ?? null,
        utm_medium: body.utm_medium ?? null,
        utm_campaign: body.utm_campaign ?? null,
        integration: "greatpages",
        gp_url: body._gp_url ?? null,
        gp_page_id: body._gp_page_id ?? null,
        gp_form_id: body._gp_form_id ?? null,
        gp_device: body._gp_device ?? null,
        gp_ip: body._gp_ip ?? null,
        gp_country: body._gp_country ?? null,
        gp_utm_id: body._gp_utm_id ?? null,
        page_url: body.page_url ?? body._gp_url ?? null,
        referrer: body.referrer ?? null,
        property_name: body.property_name ?? null,
        form_fields: formFields,
      },
    });

    console.log("[lead-intake] created lead:", newLead.id, "from:", source, isRentalProperty ? "(RENTAL)" : "");

    // ── Send Meta CAPI conversion event (Lead) if auto_conversions enabled ──
    if (!isRentalProperty) {
      try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const capiRes = await fetch(`${supabaseUrl}/functions/v1/meta-send-conversion`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceKey}`,
          },
          body: JSON.stringify({
            event_name: "Lead",
            lead_id: newLead.id,
            email: email ?? null,
            phone: phone ?? null,
            name: name ?? null,
          }),
        });
        const capiResult = await capiRes.json();
        console.log("[lead-intake] meta-capi result:", JSON.stringify(capiResult));
      } catch (capiErr) {
        console.warn("[lead-intake] meta-capi call failed:", capiErr);
      }
    }

    // ── RENTAL LEADS: send WhatsApp notification to rental dept, mark as perdido ──
    if (isRentalProperty) {
      // Read rental notification settings
      const { data: rentalSettings } = await supabase
        .from("notification_settings")
        .select("value")
        .eq("key", "rental_notification")
        .maybeSingle();

      const rentalConfig = (rentalSettings?.value as Record<string, string>) ?? {};
      const targetPhone = rentalConfig.target_phone || Deno.env.get("DEFAULT_NOTIFY_PHONE") || "";
      const messageTemplate =
        rentalConfig.message_template ||
        "Lead com interesse em locação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}";

      const whatsappMessage = messageTemplate
        .replace("{name}", (name as string) || "—")
        .replace("{phone}", cleanPhone || (phone as string) || "—")
        .replace("{email}", (email as string) || "—");

      // Get active WhatsApp instance
      const { data: instance } = await supabase
        .from("whatsapp_instances")
        .select("zapi_instance_id, zapi_token, zapi_client_token")
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (instance?.zapi_instance_id && instance?.zapi_token) {
        try {
          const zapiUrl = `https://api.z-api.io/instances/${instance.zapi_instance_id}/token/${instance.zapi_token}/send-text`;
          const zapiHeaders: Record<string, string> = { "Content-Type": "application/json" };
          if (instance.zapi_client_token) zapiHeaders["Client-Token"] = instance.zapi_client_token;

          await fetch(zapiUrl, {
            method: "POST",
            headers: zapiHeaders,
            body: JSON.stringify({ phone: targetPhone, message: whatsappMessage }),
          });
          console.log(`[lead-intake] Rental notification sent to ${targetPhone} for lead ${newLead.id}`);
        } catch (zapiErr) {
          console.warn("[lead-intake] Rental WhatsApp notification failed:", zapiErr);
        }
      }

      // Mark lead as perdido with rental category
      await supabase.from("leads").update({
        status: "perdido",
        objection: "Interesse em locação",
        lead_category: "locacao",
        updated_at: new Date().toISOString(),
      }).eq("id", newLead.id);

      // Audit
      await supabase.from("audit_events").insert({
        user_id: null,
        lead_id: newLead.id,
        action: "LEAD_RENTAL_AUTO_REDIRECTED",
        metadata: {
          property_code: resolvedPropertyCode,
          target_phone: targetPhone,
          source: resolvedSource,
        },
      });

      // ★ Sync rental status to Imoview
      try {
        await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/imoview-sync-lead-update`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({ action: "update_status", lead_id: newLead.id }),
        });
        console.log(`[lead-intake] Rental status synced to Imoview for new lead ${newLead.id}`);
      } catch (syncErr) {
        console.warn("[lead-intake] Imoview rental sync failed:", syncErr);
      }

      return new Response(
        JSON.stringify({
          lead_id: newLead.id,
          deduplicated: false,
          rental: true,
          distributed: false,
        }),
        { status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Auto-distribute lead to a random online corretor (SALES ONLY) ────────
    // Leads without a phone number stay in pool until admin fills in the number
    const hasPhone = !!(cleanPhone || phone);
    if (!hasPhone) {
      console.log(`[lead-intake] lead ${newLead.id} has no phone → stays in pool (pending admin phone fill)`);

      await supabase.from("audit_events").insert({
        user_id: null,
        lead_id: newLead.id,
        action: "LEAD_HELD_NO_PHONE",
        metadata: { reason: "Lead sem telefone — aguardando preenchimento pelo admin para distribuir." },
      });

      return new Response(
        JSON.stringify({
          lead_id: newLead.id,
          deduplicated: false,
          distributed: false,
          held_reason: "no_phone",
        }),
        { status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Pré-distribuição: tenta achar corretor responsável no Imoview ──
    let preAssigned = false;
    try {
      const _supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const _serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const preRes = await fetch(`${_supabaseUrl}/functions/v1/imoview-pre-distribute`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${_serviceKey}` },
        body: JSON.stringify({ lead_id: newLead.id, phone: cleanPhone }),
      });
      const preJson: any = await preRes.json().catch(() => ({}));
      if (preJson?.assigned) {
        preAssigned = true;
        console.log(`[lead-intake] Imoview pré-distribuição: lead ${newLead.id} → ${preJson.assigned_name} (${preJson.corretor_codigo})`);
      } else {
        console.log(`[lead-intake] Imoview pré-distribuição skip: ${preJson?.reason ?? 'unknown'}`);
      }
    } catch (preErr) {
      console.warn("[lead-intake] Imoview pre-distribute call failed:", preErr);
    }

    let distResult: any = null;
    if (!preAssigned) {
      const { data: dr, error: distError } = await supabase.rpc("auto_distribute_lead", {
        p_lead_id: newLead.id,
      });
      distResult = dr;
      if (distError) {
        console.warn("[lead-intake] auto_distribute_lead error:", distError.message);
      } else {
        const dist = distResult as any;
        if (dist?.success) {
          console.log("[lead-intake] lead auto-distributed to:", dist.assigned_to);
        } else {
          console.log("[lead-intake] lead stays in pool:", dist?.error, dist?.message ?? "");
        }
      }
    } else {
      distResult = { success: true, via: "imoview_lookup" };
    }

    return new Response(
      JSON.stringify({
        lead_id: newLead.id,
        deduplicated: false,
        distributed: (distResult as any)?.success ?? false,
        assigned_to: (distResult as any)?.assigned_to ?? null,
      }),
      { status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[lead-intake] error:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
