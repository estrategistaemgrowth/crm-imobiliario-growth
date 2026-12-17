import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } }
  );

  const token = authHeader.replace("Bearer ", "");
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Only admins can delete users
  const { data: roleRow } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id)
    .eq("role", "admin")
    .maybeSingle();

  if (!roleRow) {
    return new Response(JSON.stringify({ error: "Forbidden: admin only" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { user_id } = await req.json();

  if (!user_id) {
    return new Response(JSON.stringify({ error: "user_id é obrigatório" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Prevent self-deletion
  if (user_id === userData.user.id) {
    return new Response(JSON.stringify({ error: "Você não pode excluir a si mesmo." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    // Clean up related data before deleting auth user
    // Order matters due to foreign key constraints

    // 1. Unassign leads
    await admin.from("leads").update({ assigned_to: null, status: "novo", updated_at: new Date().toISOString() }).eq("assigned_to", user_id);

    // 2. Deactivate lead assignments
    await admin.from("lead_assignments").update({ active: false }).eq("user_id", user_id);

    // 3. Cancel pending lead tasks
    await admin.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("user_id", user_id).eq("status", "pending");

    // 4. Delete corretor presence
    await admin.from("corretor_presence").delete().eq("user_id", user_id);

    // 5. Delete daily quota
    await admin.from("daily_quota").delete().eq("user_id", user_id);

    // 6. Delete agent scores
    await admin.from("agent_scores").delete().eq("user_id", user_id);

    // 7. Delete score events
    await admin.from("score_events").delete().eq("user_id", user_id);

    // 8. Delete marketing scores & events
    await admin.from("marketing_score_events").delete().eq("user_id", user_id);
    await admin.from("marketing_scores").delete().eq("user_id", user_id);

    // 9. Delete user role
    await admin.from("user_roles").delete().eq("user_id", user_id);

    // 10. Delete profile
    await admin.from("profiles").delete().eq("id", user_id);

    // 11. Delete auth user
    const { error: deleteErr } = await admin.auth.admin.deleteUser(user_id);
    if (deleteErr) throw deleteErr;

    // Audit
    await admin.from("audit_events").insert({
      user_id: userData.user.id,
      action: "USER_DELETED",
      metadata: { deleted_user_id: user_id },
    });

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[admin-delete-user] error:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
