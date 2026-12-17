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

/** Authenticate with Imoview App_ endpoints using stored credentials */
async function getCodigoAcesso(imoviewApiKey: string): Promise<{ code: string | null; userId?: number; debug?: unknown }> {
  const now = Date.now();
  if (cachedAuth && now < cachedAuth.expiresAt && cachedAuth.code) {
    return { code: cachedAuth.code, userId: cachedAuth.userId };
  }

  const email = Deno.env.get("IMOVIEW_USER_EMAIL");
  const password = Deno.env.get("IMOVIEW_USER_PASSWORD");
  if (!email || !password) {
    console.log("[imoview-proxy] Missing IMOVIEW_USER_EMAIL or IMOVIEW_USER_PASSWORD");
    return { code: null, debug: "missing_credentials" };
  }

  const md5Hash = await md5Hex(password);

  const url = `${IMOVIEW_BASE}/Usuario/App_ValidarAcesso?email=${encodeURIComponent(email)}&senha=${encodeURIComponent(md5Hash)}`;
  console.log("[imoview-proxy] Calling App_ValidarAcesso for:", email);

  const res = await fetchWithTimeout(url, { method: "GET", headers: { "chave": imoviewApiKey } });
  const text = await res.text();
  console.log("[imoview-proxy] App_ValidarAcesso status:", res.status, "body:", text.substring(0, 500));

  if (!res.ok) return { code: null, debug: { status: res.status, body: text } };

  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(text); } catch { return { code: null, debug: { status: res.status, body: text } }; }

  const code = String(parsed.codigoacesso ?? parsed.CodigoAcesso ?? "");
  const userId = Number(parsed.codigousuario ?? parsed.CodigoUsuario ?? 0);

  if (code) {
    cachedAuth = { code, userId: userId || undefined, expiresAt: now + 10 * 60 * 1000 };
  }

  return { code: code || null, userId: userId || undefined, debug: parsed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Authenticate user
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return jsonRes({ error: "Unauthorized" }, 401);

  const token = authHeader.replace("Bearer ", "");
  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
  );
  const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token);
  if (authError || !user) return jsonRes({ error: "Invalid token" }, 401);

  // Check Imoview API key
  const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
  if (!imoviewApiKey) return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);

  // Parse request body
  let body: { endpoint: string; method?: string; payload?: unknown; use_app_auth?: boolean };
  try {
    body = await req.json();
  } catch {
    return jsonRes({ error: "Invalid JSON body" }, 400);
  }

  const { endpoint, method = "GET", payload, use_app_auth = false } = body;
  if (!endpoint) return jsonRes({ error: "endpoint é obrigatório" }, 400);

  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

  const allowedPrefixes = [
    "/Imovel/",
    "/Atendimento/",
    "/Agenda/",
    "/Cliente/",
    "/Lead/",
    "/Usuario/",
  ];
  if (!allowedPrefixes.some((p) => cleanEndpoint.startsWith(p))) {
    return jsonRes({ error: "Endpoint não permitido" }, 403);
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "chave": imoviewApiKey,
    };

    // For App_ endpoints, get codigoacesso and codigousuario
    let appUserId: number | undefined;
    if (use_app_auth || cleanEndpoint.includes("App_")) {
      const { code: codigoAcesso, userId, debug } = await getCodigoAcesso(imoviewApiKey);
      if (!codigoAcesso) {
        return jsonRes({ error: "Falha na autenticação App_ do Imoview.", debug }, 401);
      }
      headers["codigoacesso"] = codigoAcesso;
      appUserId = userId;
    }

    // Build final URL, auto-appending codigoUsuario for App_ endpoints that need it
    let finalUrl = `${IMOVIEW_BASE}${cleanEndpoint}`;
    if (appUserId && cleanEndpoint.includes("App_") && !cleanEndpoint.includes("codigoUsuario")) {
      const separator = cleanEndpoint.includes("?") ? "&" : "?";
      finalUrl += `${separator}codigoUsuario=${appUserId}`;
    }

    const fetchOptions: RequestInit = { method: method.toUpperCase(), headers };

    if (payload && ["POST", "PUT", "PATCH"].includes(method.toUpperCase())) {
      fetchOptions.body = JSON.stringify(payload);
    }

    const response = await fetchWithTimeout(finalUrl, fetchOptions);
    const contentType = response.headers.get("content-type") ?? "";

    let responseData: unknown;
    if (contentType.includes("application/json")) {
      responseData = await response.json();
    } else {
      responseData = await response.text();
    }

    return jsonRes({
      success: response.ok,
      status: response.status,
      data: responseData,
    }, response.ok ? 200 : response.status);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao chamar API Imoview";
    console.error("[imoview-proxy] error:", message);
    return jsonRes({ error: message }, 502);
  }
});
