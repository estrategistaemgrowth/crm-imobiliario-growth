import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const ZAPI_BASE = "https://api.z-api.io/instances";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Auth: validate JWT manually
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
    const userId = claimsData.claims.sub as string;

    // Check admin role
    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } }
    );

    const { data: roleCheck } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleCheck) {
      return jsonResponse({ error: "Admin access required" }, 403);
    }

    // Parse action
    const url = new URL(req.url);
    const action = url.searchParams.get("action");
    const instanceName = url.searchParams.get("instance");

    if (!action) {
      return jsonResponse({ error: "Missing 'action' query param" }, 400);
    }

    // For actions that need instance data, fetch from DB
    let instance: any = null;
    if (instanceName) {
      const { data } = await adminClient
        .from("whatsapp_instances")
        .select("*")
        .eq("instance_name", instanceName)
        .eq("is_active", true)
        .maybeSingle();
      instance = data;
    }

    // For create_instance, we need body data
    let body: any = {};
    if (req.method === "POST") {
      try { body = await req.json(); } catch { /* empty */ }
    }

    // Helper to build Z-API URL for an instance
    function zapiUrl(inst: any, path = "") {
      return `${ZAPI_BASE}/${inst.zapi_instance_id}/token/${inst.zapi_token}${path}`;
    }

    function zapiHeaders(inst: any) {
      const h: Record<string, string> = { "Content-Type": "application/json" };
      if (inst.zapi_client_token) {
        h["Client-Token"] = inst.zapi_client_token;
      }
      return h;
    }

    switch (action) {
      case "test_connection": {
        // Test Z-API connection by checking instance status
        const instId = instance?.zapi_instance_id || body.zapi_instance_id;
        const instToken = instance?.zapi_token || body.zapi_token;
        const clientToken = instance?.zapi_client_token || body.zapi_client_token;
        if (!instId || !instToken) {
          return jsonResponse({ error: "Missing Z-API Instance ID or Token" }, 400);
        }
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (clientToken) headers["Client-Token"] = clientToken;

        const res = await fetch(`${ZAPI_BASE}/${instId}/token/${instToken}/status`, {
          headers,
        });
        const data = await res.json().catch(() => ({}));
        return jsonResponse({ success: res.ok, status: res.status, data });
      }

      case "register_instance": {
        // Register a Z-API instance in our DB (instance is created in Z-API dashboard)
        if (!body.instance_name || !body.zapi_instance_id || !body.zapi_token) {
          return jsonResponse({ error: "Missing required fields: instance_name, zapi_instance_id, zapi_token" }, 400);
        }

        await adminClient.from("whatsapp_instances").upsert({
          instance_name: body.instance_name.trim(),
          zapi_instance_id: body.zapi_instance_id.trim(),
          zapi_token: body.zapi_token.trim(),
          zapi_client_token: body.zapi_client_token?.trim() || null,
          status: "created",
          connection_state: "close",
          created_by: userId,
        }, { onConflict: "instance_name" });

        await adminClient.from("audit_events").insert({
          user_id: userId,
          action: "WHATSAPP_INSTANCE_REGISTERED",
          metadata: { instance_name: body.instance_name },
        });

        return jsonResponse({ success: true });
      }

      case "connect": {
        if (!instance) return jsonResponse({ error: "Instance not found" }, 404);
        // Get QR Code image (base64)
        const res = await fetch(zapiUrl(instance, "/qr-code/image"), {
          headers: zapiHeaders(instance),
        });
        const data = await res.json().catch(() => ({}));
        return jsonResponse({ success: res.ok, data });
      }

      case "connection_state": {
        if (!instance) return jsonResponse({ error: "Instance not found" }, 404);
        const res = await fetch(zapiUrl(instance, "/status"), {
          headers: zapiHeaders(instance),
        });
        const data = await res.json().catch(() => ({}));

        // Z-API returns { connected: true/false, smartphoneConnected: true/false, session: ... }
        const connected = data?.connected === true;
        const state = connected ? "open" : "close";

        await adminClient.from("whatsapp_instances").update({
          connection_state: state,
          status: connected ? "connected" : "disconnected",
          last_seen_at: connected ? new Date().toISOString() : undefined,
        }).eq("instance_name", instance.instance_name);

        return jsonResponse({ success: res.ok, state, data });
      }

      case "set_webhook": {
        if (!instance) return jsonResponse({ error: "Instance not found" }, 404);
        const webhookUrl = body.webhook_url;
        if (!webhookUrl) return jsonResponse({ error: "Missing webhook_url" }, 400);

        // Z-API: update all webhooks at once
        const res = await fetch(zapiUrl(instance, "/update-webhook-received"), {
          method: "PUT",
          headers: zapiHeaders(instance),
          body: JSON.stringify({ value: webhookUrl }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          await adminClient.from("whatsapp_instances").update({
            webhook_url: webhookUrl,
            webhook_enabled: true,
          }).eq("instance_name", instance.instance_name);

          await adminClient.from("audit_events").insert({
            user_id: userId,
            action: "WHATSAPP_WEBHOOK_SET",
            metadata: { instance_name: instance.instance_name, webhook_url: webhookUrl },
          });
        }

        return jsonResponse({ success: res.ok, data });
      }

      case "sync_status": {
        if (!instance) return jsonResponse({ error: "Instance not found" }, 404);

        // Check connection status
        const statusRes = await fetch(zapiUrl(instance, "/status"), {
          headers: zapiHeaders(instance),
        });
        const statusData = await statusRes.json().catch(() => ({}));

        const connected = statusData?.connected === true;

        // Get profile info
        let profileName: string | null = null;
        let ownerJid: string | null = null;
        let profilePicUrl: string | null = null;

        if (connected) {
          try {
            const profileRes = await fetch(zapiUrl(instance, "/phone"), {
              headers: zapiHeaders(instance),
            });
            const profileData = await profileRes.json().catch(() => ({}));
            ownerJid = profileData?.phone ?? null;
          } catch { /* ignore */ }

          try {
            const nameRes = await fetch(zapiUrl(instance, "/profile-name"), {
              headers: zapiHeaders(instance),
            });
            const nameData = await nameRes.json().catch(() => ({}));
            profileName = nameData?.name ?? null;
          } catch { /* ignore */ }

          try {
            const picRes = await fetch(zapiUrl(instance, "/profile-picture"), {
              headers: zapiHeaders(instance),
            });
            const picData = await picRes.json().catch(() => ({}));
            profilePicUrl = picData?.profilePictureUrl ?? null;
          } catch { /* ignore */ }
        }

        await adminClient.from("whatsapp_instances").update({
          connection_state: connected ? "open" : "close",
          status: connected ? "connected" : "disconnected",
          owner_jid: ownerJid,
          profile_name: profileName,
          profile_picture_url: profilePicUrl,
          last_seen_at: new Date().toISOString(),
        }).eq("instance_name", instance.instance_name);

        return jsonResponse({ success: true, connected, profileName, ownerJid });
      }

      case "logout": {
        if (!instance) return jsonResponse({ error: "Instance not found" }, 404);
        const res = await fetch(zapiUrl(instance, "/logout"), {
          method: "POST",
          headers: zapiHeaders(instance),
        });
        const data = await res.json().catch(() => ({}));

        await adminClient.from("whatsapp_instances").update({
          status: "disconnected",
          connection_state: "close",
        }).eq("instance_name", instance.instance_name);

        await adminClient.from("audit_events").insert({
          user_id: userId,
          action: "WHATSAPP_INSTANCE_LOGOUT",
          metadata: { instance_name: instance.instance_name },
        });

        return jsonResponse({ success: res.ok, data });
      }

      default:
        return jsonResponse({ error: `Unknown action: ${action}` }, 400);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[zapi-admin] error:", message);
    return jsonResponse({ error: message }, 500);
  }
});
