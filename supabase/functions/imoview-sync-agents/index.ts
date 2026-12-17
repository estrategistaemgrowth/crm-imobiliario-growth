import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const IMOVIEW_BASE = "https://api.imoview.com.br";
const FETCH_TIMEOUT_MS = 15_000;

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function md5Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest("MD5", data);
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function fetchWithTimeout(url: string, opts: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// In-memory auth cache (per isolate, TTL 10 min)
let cachedAuth: { code: string; userId?: number; expiresAt: number } | null = null;

async function getCodigoAcesso(imoviewApiKey: string) {
  const now = Date.now();
  if (cachedAuth && now < cachedAuth.expiresAt && cachedAuth.code) {
    return { code: cachedAuth.code, userId: cachedAuth.userId };
  }

  const email = Deno.env.get("IMOVIEW_USER_EMAIL");
  const password = Deno.env.get("IMOVIEW_USER_PASSWORD");
  if (!email || !password) return { code: null };

  const md5Hash = await md5Hex(password);

  const url = `${IMOVIEW_BASE}/Usuario/App_ValidarAcesso?email=${encodeURIComponent(email)}&senha=${encodeURIComponent(md5Hash)}`;
  const res = await fetchWithTimeout(url, { method: "GET", headers: { chave: imoviewApiKey } });
  if (!res.ok) return { code: null };

  const parsed = await res.json();
  const code = String(parsed.codigoacesso ?? parsed.CodigoAcesso ?? "");
  const userId = Number(parsed.codigousuario ?? parsed.CodigoUsuario ?? 0);

  if (code) {
    cachedAuth = { code, userId: userId || undefined, expiresAt: now + 10 * 60 * 1000 };
  }

  return { code: code || null, userId: userId || undefined };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return jsonRes({ error: "Unauthorized" }, 401);

  const token = authHeader.replace("Bearer ", "");
  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
  const anonClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
  );
  const { data: { user }, error: authError } = await anonClient.auth.getUser(token);
  if (authError || !user) return jsonRes({ error: "Invalid token" }, 401);

  const { data: roleData } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .single();
  if (roleData?.role !== "admin") return jsonRes({ error: "Admin only" }, 403);

  const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
  if (!imoviewApiKey) return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);

  const { code: codigoAcesso, userId: appUserId } = await getCodigoAcesso(imoviewApiKey);
  if (!codigoAcesso) return jsonRes({ error: "Falha na autenticação Imoview" }, 401);

  try {
    // Fetch users/brokers from Imoview
    let url = `${IMOVIEW_BASE}/Usuario/App_RetornarUsuarios`;
    if (appUserId) url += `?codigoUsuario=${appUserId}`;

    const res = await fetchWithTimeout(url, {
      headers: { chave: imoviewApiKey, codigoacesso: codigoAcesso },
    });

    if (!res.ok) {
      const text = await res.text();
      return jsonRes({ error: "Falha ao buscar usuários do Imoview", details: text }, 502);
    }

    const data = await res.json();
    const users = Array.isArray(data) ? data : (data?.lista ?? data?.usuarios ?? []);
    console.log("[sync-agents] Got", users.length, "users from Imoview");

    // Filter only active brokers (corretores)
    const brokers = users.filter((u: any) => {
      const perfil = (u.perfil ?? u.Perfil ?? "").toLowerCase();
      const situacao = (u.situacao ?? u.Situacao ?? "").toLowerCase();
      return (perfil.includes("corretor") || perfil.includes("corretores")) && situacao === "ativo";
    });

    const toSync = brokers;

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const results: Array<{ name: string; email: string; action: string }> = [];

    const DEFAULT_PASSWORD = "12345678";

    for (const broker of toSync) {
      const name = String(broker.nome ?? broker.Nome ?? broker.name ?? "").trim();
      const email = String(broker.email ?? broker.Email ?? "").trim().toLowerCase();
      const creci = String(broker.creci ?? broker.Creci ?? "").trim();
      const imoviewId = String(broker.codigo ?? broker.Codigo ?? broker.codigousuario ?? "");
      const foto = String(broker.foto ?? broker.Foto ?? broker.urlfoto ?? broker.URLFoto ?? "").trim();
      const telefone = String(broker.telefone ?? broker.Telefone ?? broker.celular ?? broker.Celular ?? "").trim();

      if (!email || !name) { skipped++; continue; }

      // Check if user already exists in profiles by email
      const { data: existingProfile } = await supabaseAdmin
        .from("profiles")
        .select("id, email")
        .eq("email", email)
        .maybeSingle();

      if (existingProfile) {
        // Update profile with photo, creci, phone from Imoview
        const profileUpdate: Record<string, any> = { updated_at: new Date().toISOString() };
        if (foto) profileUpdate.avatar_url = foto;
        if (creci) profileUpdate.creci = creci;
        if (telefone) profileUpdate.phone = telefone;

        await supabaseAdmin.from("profiles").update(profileUpdate).eq("id", existingProfile.id);

        await supabaseAdmin.from("imoview_sync_map").upsert(
          { entity_type: "agent", local_id: existingProfile.id, imoview_id: imoviewId, synced_at: new Date().toISOString(), metadata: { creci, name, foto, telefone } },
          { onConflict: "entity_type,local_id" },
        );
        updated++;
        results.push({ name, email, action: "updated" });
        continue;
      }

      // Create auth user
      const { data: newUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: DEFAULT_PASSWORD,
        email_confirm: true,
        user_metadata: { name },
      });

      if (createErr) {
        console.error("[sync-agents] Error creating user:", email, createErr.message);
        skipped++;
        results.push({ name, email, action: `error: ${createErr.message}` });
        continue;
      }

      const userId = newUser.user.id;

      // Create profile with all available data
      await supabaseAdmin.from("profiles").upsert(
        { 
          id: userId, name, email, 
          avatar_url: foto || null,
          creci: creci || null,
          phone: telefone || null,
          updated_at: new Date().toISOString() 
        },
        { onConflict: "id" },
      );

      // Assign corretor role
      await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: "corretor" });

      // Save sync map
      await supabaseAdmin.from("imoview_sync_map").upsert(
        { entity_type: "agent", local_id: userId, imoview_id: imoviewId, synced_at: new Date().toISOString(), metadata: { creci, name, foto, telefone } },
        { onConflict: "entity_type,local_id" },
      );

      created++;
      results.push({ name, email, action: "created" });
    }

    // Log
    await supabaseAdmin.from("integration_sync_logs").insert({
      integration: "imoview_agents",
      status: "success",
      triggered_by: user.id,
      items_processed: toSync.length,
      items_created: created,
      items_updated: updated,
      items_errored: skipped,
      finished_at: new Date().toISOString(),
    });

    return jsonRes({
      success: true,
      total_imoview: users.length,
      brokers_found: toSync.length,
      created,
      updated,
      skipped,
      results: results.slice(0, 20),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao sincronizar corretores";
    console.error("[sync-agents] error:", message);
    return jsonRes({ error: message }, 500);
  }
});
