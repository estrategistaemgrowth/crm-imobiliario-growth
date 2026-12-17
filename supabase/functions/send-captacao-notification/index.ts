import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    // Validate JWT
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Missing auth" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const token = authHeader.replace("Bearer ", "");
    const anonClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: authError } = await anonClient.auth.getClaims(token);
    if (authError || !claimsData?.claims?.sub) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const user = { id: claimsData.claims.sub as string };

    const { lead_id, lead_name, lead_phone, lead_email } = await req.json();

    // Read captação notification settings
    const { data: settings } = await supabase
      .from("notification_settings")
      .select("value")
      .eq("key", "captacao_notification")
      .maybeSingle();

    const config = (settings?.value as Record<string, string>) ?? {};
    const targetPhone = config.target_phone || Deno.env.get("DEFAULT_NOTIFY_PHONE") || "";
    const messageTemplate =
      config.message_template ||
      "Lead com interesse em captação/avaliação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}";

    const firstName = lead_name ? lead_name.trim().split(/\s+/)[0] : "—";

    const message = messageTemplate
      .replace("{name}", firstName)
      .replace("{phone}", lead_phone || "—")
      .replace("{email}", lead_email || "—");

    // Get first active WhatsApp instance
    const { data: instance } = await supabase
      .from("whatsapp_instances")
      .select("zapi_instance_id, zapi_token, zapi_client_token")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    if (!instance?.zapi_instance_id || !instance?.zapi_token) {
      return new Response(
        JSON.stringify({ error: "No active WhatsApp instance" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Send message via Z-API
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
      body: JSON.stringify({ phone: targetPhone, message }),
    });
    const zapiData = await zapiRes.json();

    // 1. Rollback quota for this user
    await supabase.rpc("rollback_quota_for_category", {
      _user_id: user.id,
      _lead_id: lead_id,
      _category: "captacao",
    });

    // 2. Mark lead as perdido with objection "Interesse em captação", unassign
    await supabase
      .from("leads")
      .update({
        status: "perdido",
        objection: "Interesse em captação",
        assigned_to: null,
        lead_category: "captacao",
        updated_at: new Date().toISOString(),
      })
      .eq("id", lead_id);

    // 3. Cancel pending tasks
    await supabase
      .from("lead_tasks")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("lead_id", lead_id)
      .eq("status", "pending");

    // 4. Deactivate assignments
    await supabase
      .from("lead_assignments")
      .update({ active: false })
      .eq("lead_id", lead_id)
      .eq("active", true);

    // 5. Audit
    await supabase.from("audit_events").insert({
      user_id: user.id,
      lead_id,
      action: "LEAD_SENT_TO_CAPTACAO",
      metadata: {
        target_phone: targetPhone,
        zapi_response: zapiData,
        lead_name,
        lead_phone,
        lead_email,
      },
    });

    return new Response(
      JSON.stringify({ success: true, zapi: zapiData }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
