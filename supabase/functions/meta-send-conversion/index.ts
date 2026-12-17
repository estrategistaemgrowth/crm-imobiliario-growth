import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { crypto } from "https://deno.land/std@0.208.0/crypto/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const META_GRAPH_URL = "https://graph.facebook.com/v21.0";

async function sha256(value: string): Promise<string> {
  const data = new TextEncoder().encode(value.trim().toLowerCase());
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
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

  try {
    const body = await req.json();
    const { event_name, lead_id, email, phone, name, value, currency } = body;

    if (!event_name || !lead_id) {
      return new Response(
        JSON.stringify({ error: "event_name e lead_id são obrigatórios" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    // Load Meta Ads settings
    const { data: settingsRow } = await supabase
      .from("notification_settings")
      .select("value")
      .eq("key", "meta_ads_settings")
      .single();

    if (!settingsRow) {
      return new Response(
        JSON.stringify({ error: "Meta Ads não configurado" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const settings = settingsRow.value as Record<string, unknown>;
    const secretToken = Deno.env.get("META_LEADGEN_PAGE_TOKEN");
    const fallbackToken = typeof settings.access_token === "string" ? settings.access_token : "";
    const accessToken = secretToken ?? fallbackToken;
    const datasetId = settings.dataset_id as string;
    const autoConversions = settings.auto_conversions as boolean;

    if (!accessToken || !datasetId) {
      return new Response(
        JSON.stringify({ error: "Token do Meta e Dataset ID são obrigatórios para enviar conversões." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!autoConversions) {
      console.log("[meta-capi] Auto conversions disabled, skipping.");
      return new Response(
        JSON.stringify({ success: false, reason: "auto_conversions disabled" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Build user_data with hashed PII
    const userData: Record<string, string[]> = {};
    if (email) userData.em = [await sha256(email)];
    if (phone) {
      // Normalize phone: remove non-digits, ensure country code
      let cleanPhone = phone.replace(/\D/g, "");
      if (cleanPhone.length <= 11) cleanPhone = "55" + cleanPhone;
      userData.ph = [await sha256(cleanPhone)];
    }
    if (name) {
      const parts = name.trim().split(/\s+/);
      if (parts.length > 0) userData.fn = [await sha256(parts[0])];
      if (parts.length > 1) userData.ln = [await sha256(parts[parts.length - 1])];
    }
    userData.country = [await sha256("br")];

    const customData: Record<string, unknown> = { lead_id };
    if (value != null) customData.value = value;
    if (currency) customData.currency = currency;

    const eventPayload = {
      data: [
        {
          event_name,
          event_time: Math.floor(Date.now() / 1000),
          action_source: "system_generated",
          user_data: userData,
          custom_data: customData,
        },
      ],
    };

    console.log("[meta-capi] Sending event:", event_name, "for lead:", lead_id);

    const capiUrl = `${META_GRAPH_URL}/${datasetId}/events?access_token=${accessToken}`;
    const metaRes = await fetch(capiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(eventPayload),
    });

    const metaData = await metaRes.json();

    // Log the conversion attempt
    await supabase.from("meta_conversion_log").insert({
      event_name,
      lead_id,
      payload: eventPayload,
      response: metaData,
      status: metaRes.ok ? "sent" : "error",
    });

    if (!metaRes.ok) {
      console.error("[meta-capi] Meta API error:", JSON.stringify(metaData));
      return new Response(
        JSON.stringify({ success: false, error: metaData.error ?? metaData }),
        { status: metaRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    console.log("[meta-capi] Event sent successfully:", event_name, "events_received:", metaData.events_received);

    return new Response(
      JSON.stringify({ success: true, events_received: metaData.events_received }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[meta-capi] error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
