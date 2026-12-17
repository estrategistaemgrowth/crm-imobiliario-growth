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

  // Verify caller via service role getUser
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

  const callerId = userData.user.id;

  // Check admin role

  const { data: roleRow } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", callerId)
    .eq("role", "admin")
    .maybeSingle();

  if (!roleRow) {
    return new Response(JSON.stringify({ error: "Forbidden: admin only" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { email, name, password, department } = await req.json();
  if (!email || !name) {
    return new Response(JSON.stringify({ error: "email e name são obrigatórios" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    // Create user with admin API
    const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password: password ?? Math.random().toString(36).slice(-10) + "A1!",
      email_confirm: true,
      user_metadata: { name: name.trim() },
    });

    if (createErr) throw createErr;
    const userId = newUser.user!.id;

    // Ensure profile exists (trigger may already handle this)
    await admin.from("profiles").upsert({
      id: userId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      department: department || "vendas",
      updated_at: new Date().toISOString(),
    });

    // Assign corretor role
    await admin.from("user_roles").upsert({
      user_id: userId,
      role: "corretor",
    });

    return new Response(
      JSON.stringify({ success: true, user_id: userId }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[admin-invite-agent] error:", message);

    // Duplicate email — return 409 with friendly message
    const isDuplicate =
      message.toLowerCase().includes("already been registered") ||
      message.toLowerCase().includes("already registered") ||
      message.toLowerCase().includes("duplicate");

    return new Response(JSON.stringify({ error: isDuplicate
      ? "Este e-mail já está cadastrado no sistema."
      : message
    }), {
      status: isDuplicate ? 409 : 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
