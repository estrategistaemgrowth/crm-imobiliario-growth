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

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } }
    );

    // Fetch pending messages whose scheduled time has passed
    const { data: messages, error: fetchErr } = await supabase
      .from("whatsapp_scheduled_messages")
      .select("*")
      .eq("status", "pending")
      .lte("scheduled_at", new Date().toISOString())
      .order("scheduled_at", { ascending: true })
      .limit(20);

    if (fetchErr) {
      console.error("[send-scheduled] fetch error:", fetchErr);
      return new Response(JSON.stringify({ error: fetchErr.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!messages || messages.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0 }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`[send-scheduled] Processing ${messages.length} scheduled messages`);
    let sentCount = 0;

    for (const msg of messages) {
      try {
        // Get instance credentials
        const { data: inst } = await supabase
          .from("whatsapp_instances")
          .select("zapi_instance_id, zapi_token, zapi_client_token")
          .eq("instance_name", msg.instance_name)
          .eq("is_active", true)
          .maybeSingle();

        if (!inst?.zapi_instance_id || !inst?.zapi_token) {
          console.warn(`[send-scheduled] No credentials for instance ${msg.instance_name}`);
          await supabase.from("whatsapp_scheduled_messages")
            .update({ status: "failed", error: "No instance credentials", sent_at: new Date().toISOString() })
            .eq("id", msg.id);
          continue;
        }

        // Send via Z-API
        const zapiUrl = `https://api.z-api.io/instances/${inst.zapi_instance_id}/token/${inst.zapi_token}/send-text`;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (inst.zapi_client_token) {
          headers["Client-Token"] = inst.zapi_client_token;
        }

        const res = await fetch(zapiUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({
            phone: msg.phone,
            message: msg.message,
          }),
        });

        if (!res.ok) {
          const errBody = await res.text();
          console.warn(`[send-scheduled] Send failed for ${msg.id}:`, res.status, errBody);
          await supabase.from("whatsapp_scheduled_messages")
            .update({ status: "failed", error: `${res.status}: ${errBody.substring(0, 200)}`, sent_at: new Date().toISOString() })
            .eq("id", msg.id);
        } else {
          console.log(`[send-scheduled] Sent scheduled message ${msg.id} to ${msg.phone}`);
          await supabase.from("whatsapp_scheduled_messages")
            .update({ status: "sent", sent_at: new Date().toISOString() })
            .eq("id", msg.id);
          sentCount++;
        }
      } catch (err) {
        console.error(`[send-scheduled] Error processing ${msg.id}:`, err);
        await supabase.from("whatsapp_scheduled_messages")
          .update({ status: "failed", error: String(err).substring(0, 200), sent_at: new Date().toISOString() })
          .eq("id", msg.id);
      }
    }

    return new Response(JSON.stringify({ ok: true, sent: sentCount, total: messages.length }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal error";
    console.error("[send-scheduled] fatal error:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
