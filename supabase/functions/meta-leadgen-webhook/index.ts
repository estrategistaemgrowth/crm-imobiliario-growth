import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const META_GRAPH_URL = "https://graph.facebook.com/v21.0";

Deno.serve(async (req) => {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // ─── GET: Meta webhook verification ───
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");

    const verifyToken = Deno.env.get("META_LEADGEN_VERIFY_TOKEN");

    if (mode === "subscribe" && token === verifyToken) {
      console.log("[meta-leadgen] Webhook verified successfully");
      return new Response(challenge, { status: 200, headers: corsHeaders });
    }

    console.warn("[meta-leadgen] Webhook verification failed. mode:", mode, "token match:", token === verifyToken);
    return new Response("Forbidden", { status: 403, headers: corsHeaders });
  }

  // ─── POST: Receive leadgen events ───
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const payload = await req.json();
    console.log("[meta-leadgen] Received webhook:", JSON.stringify(payload).slice(0, 500));

    // Meta sends: { object: "page", entry: [{ id, time, changes: [{ field: "leadgen", value: { ... } }] }] }
    if (payload.object !== "page") {
      console.log("[meta-leadgen] Ignoring non-page object:", payload.object);
      return new Response(JSON.stringify({ ok: true, skipped: "not_page" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const pageToken = Deno.env.get("META_LEADGEN_PAGE_TOKEN");
    if (!pageToken) {
      console.error("[meta-leadgen] META_LEADGEN_PAGE_TOKEN not configured");
      return new Response(JSON.stringify({ error: "Page token not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });

    const results: any[] = [];

    for (const entry of payload.entry ?? []) {
      const pageId = entry.id;

      for (const change of entry.changes ?? []) {
        if (change.field !== "leadgen") continue;

        const leadgenId = change.value?.leadgen_id;
        const formId = change.value?.form_id;
        const adId = change.value?.ad_id;
        const createdTime = change.value?.created_time;

        if (!leadgenId) {
          console.warn("[meta-leadgen] Missing leadgen_id in change value");
          continue;
        }

        console.log(`[meta-leadgen] Processing leadgen_id=${leadgenId}, form_id=${formId}, page_id=${pageId}`);

        // ─── Fetch lead data from Graph API ───
        const graphUrl = `${META_GRAPH_URL}/${leadgenId}?access_token=${pageToken}`;
        const graphRes = await fetch(graphUrl);
        const graphData = await graphRes.json();

        if (!graphRes.ok || graphData.error) {
          console.error("[meta-leadgen] Graph API error:", JSON.stringify(graphData.error ?? graphData));
          
          await supabase.from("audit_events").insert({
            user_id: null,
            lead_id: null,
            action: "META_LEADGEN_GRAPH_ERROR",
            metadata: {
              leadgen_id: leadgenId,
              form_id: formId,
              page_id: pageId,
              error: graphData.error ?? graphData,
            },
          });

          results.push({ leadgen_id: leadgenId, success: false, error: "graph_api_error" });
          continue;
        }

        // ─── Parse field_data from Graph API response ───
        // graphData.field_data = [{ name: "full_name", values: ["John"] }, { name: "email", values: ["j@x.com"] }, ...]
        const fields: Record<string, string> = {};
        for (const field of graphData.field_data ?? []) {
          if (field.name && field.values && field.values.length > 0) {
            fields[field.name] = field.values[0];
          }
        }

        console.log("[meta-leadgen] Parsed fields:", JSON.stringify(fields));

        // ─── Map Meta form fields to lead-intake format ───
        const name = fields.full_name || fields.first_name || fields.nome || fields.nome_completo || "";
        const phone = fields.phone_number || fields.whatsapp || fields.telefone || fields.celular || "";
        const email = fields.email || fields.e_mail || "";

        if (!name && !phone && !email) {
          console.warn("[meta-leadgen] No usable fields from lead", leadgenId);
          results.push({ leadgen_id: leadgenId, success: false, error: "no_fields" });
          continue;
        }

        // ─── Fetch form name for campaign field ───
        let formName: string | null = null;
        if (formId) {
          try {
            const formRes = await fetch(`${META_GRAPH_URL}/${formId}?fields=name&access_token=${pageToken}`);
            const formData = await formRes.json();
            if (formData.name) formName = formData.name;
          } catch (e) {
            console.warn("[meta-leadgen] Failed to fetch form name:", e);
          }
        }

        // ─── Forward to lead-intake (server-to-server) ───
        const intakePayload = {
          name: name || "Lead Meta Ads",
          phone,
          email,
          source: "meta_ads",
          campaign: formName || `meta_form_${formId || "unknown"}`,
          ad_set: adId || undefined,
          notes: `Lead via formulário Meta Ads (leadgen_id: ${leadgenId})`,
        };

        console.log("[meta-leadgen] Forwarding to lead-intake:", JSON.stringify(intakePayload));

        const intakeUrl = `${supabaseUrl}/functions/v1/lead-intake`;
        const intakeRes = await fetch(intakeUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${supabaseKey}`,
          },
          body: JSON.stringify(intakePayload),
        });

        const intakeData = await intakeRes.json();
        console.log("[meta-leadgen] lead-intake response:", JSON.stringify(intakeData));

        // ─── Audit log ───
        await supabase.from("audit_events").insert({
          user_id: null,
          lead_id: intakeData.lead_id ?? null,
          action: "META_LEADGEN_RECEIVED",
          metadata: {
            leadgen_id: leadgenId,
            form_id: formId,
            form_name: formName,
            ad_id: adId,
            page_id: pageId,
            created_time: createdTime,
            fields,
            intake_result: intakeData,
          },
        });

        results.push({
          leadgen_id: leadgenId,
          success: intakeRes.ok,
          lead_id: intakeData.lead_id ?? null,
          deduplicated: intakeData.deduplicated ?? false,
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, results }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[meta-leadgen] error:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
