import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  try {
    const { user_id, lead_name, lead_source, custom_message } = await req.json();

    if (!user_id) {
      return new Response(JSON.stringify({ skipped: true, reason: "no user_id" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check global toggle
    const { data: toggleRow } = await admin
      .from("notification_settings")
      .select("value")
      .eq("key", "whatsapp_agent_notify")
      .maybeSingle();

    const enabled = toggleRow?.value === true || (toggleRow?.value as any)?.enabled === true;
    if (!enabled) {
      return new Response(JSON.stringify({ skipped: true, reason: "toggle_off" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get agent phone
    const { data: profile } = await admin
      .from("profiles")
      .select("phone, name")
      .eq("id", user_id)
      .single();

    if (!profile?.phone) {
      return new Response(JSON.stringify({ skipped: true, reason: "no_phone" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get first active & connected Z-API instance
    const { data: instance } = await admin
      .from("whatsapp_instances")
      .select("zapi_instance_id, zapi_token, zapi_client_token")
      .eq("is_active", true)
      .eq("connection_state", "open")
      .limit(1)
      .maybeSingle();

    if (!instance?.zapi_instance_id || !instance?.zapi_token) {
      return new Response(JSON.stringify({ skipped: true, reason: "no_zapi_instance" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Clean phone: keep only digits
    const phone = profile.phone.replace(/\D/g, "");

    const message = custom_message || `🚨 *Novo lead no Pulse!*
Você tem apenas *10 minutos* para entrar em contato.
Acesse o sistema agora!`;

    // Send via Z-API
    const zapiUrl = `https://api.z-api.io/instances/${instance.zapi_instance_id}/token/${instance.zapi_token}/send-text`;
    const zapiHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (instance.zapi_client_token) {
      zapiHeaders["Client-Token"] = instance.zapi_client_token;
    }

    const zapiRes = await fetch(zapiUrl, {
      method: "POST",
      headers: zapiHeaders,
      body: JSON.stringify({ phone, message }),
    });

    const zapiData = await zapiRes.json();

    console.log("[notify-agent-whatsapp]", {
      agent: profile.name,
      phone,
      zapiStatus: zapiRes.status,
      zapiResponse: zapiData,
    });

    return new Response(
      JSON.stringify({ success: true, agent: profile.name, phone }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[notify-agent-whatsapp] error:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
