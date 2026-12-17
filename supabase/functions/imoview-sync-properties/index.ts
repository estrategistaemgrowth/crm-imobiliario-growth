import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const IMOVIEW_BASE = "https://api.imoview.com.br";

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getField(obj: any, ...keys: string[]) {
  for (const k of keys) {
    if (obj[k] != null && obj[k] !== "") return obj[k];
  }
  return null;
}

function parseNum(v: any) {
  if (v == null) return null;
  if (typeof v === "number") return v;
  const s = String(v).replace(/R\$\s*/gi, "").replace(/\./g, "").replace(",", ".").trim();
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function mapProperty(prop: any) {
  const code = String(
    prop.codigo ?? prop.Codigo ?? prop.codigoimovel ?? prop.CodigoImovel ??
    prop.codigoImovel ?? prop.id ?? ""
  );
  if (!code) return null;

  let photos: any[] = [];
  const fotosArr = prop.fotos ?? prop.Fotos ?? [];
  if (Array.isArray(fotosArr)) {
    photos = fotosArr.map((f: any) => ({
      url: f.urlfoto ?? f.URLFoto ?? f.url ?? f.Url ?? f.URLArquivo ?? "",
      descricao: f.descricao ?? f.Descricao ?? "",
    })).filter((f: any) => f.url);
  }

  return {
    imoview_code: code,
    property_type: getField(prop, "tipo", "Tipo", "tipoImovel", "TipoImovel"),
    transaction_type: getField(prop, "finalidade", "Finalidade", "transacao", "Transacao"),
    address: getField(prop, "endereco", "Endereco", "logradouro", "Logradouro"),
    neighborhood: getField(prop, "bairro", "Bairro"),
    city: getField(prop, "cidade", "Cidade"),
    state: getField(prop, "estado", "Estado", "uf", "UF"),
    price: parseNum(getField(prop, "valorvenda", "ValorVenda", "valoraluguel", "ValorAluguel", "valor", "Valor")),
    area: parseNum(getField(prop, "areaprincipal", "AreaPrincipal", "areainterna", "AreaInterna", "area", "Area", "areatotal", "AreaTotal")),
    bedrooms: getField(prop, "numeroquartos", "NumeroQuartos", "dormitorios", "Dormitorios", "quantidadedormitorios", "QuantidadeDormitorios"),
    bathrooms: getField(prop, "numerobanhos", "NumeroBanhos", "banheiros", "Banheiros", "quantidadebanheiros", "QuantidadeBanheiros"),
    parking_spots: getField(prop, "numerovagas", "NumeroVagas", "vagas", "Vagas", "quantidadevagas", "QuantidadeVagas"),
    photos,
    details: prop,
    status: "active",
    synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const authHeader = req.headers.get("Authorization");
  const isCron = req.headers.get("x-cron") === "true";

  if (isCron) {
    const token = authHeader?.replace("Bearer ", "") ?? "";
    if (token !== Deno.env.get("SUPABASE_ANON_KEY")) {
      return jsonRes({ error: "Unauthorized cron call" }, 401);
    }
  } else {
    if (!authHeader) return jsonRes({ error: "Unauthorized" }, 401);
    const token = authHeader.replace("Bearer ", "");
    const anonClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: { user }, error: authError } = await anonClient.auth.getUser(token);
    if (authError || !user) return jsonRes({ error: "Invalid token" }, 401);
    const { data: roleData } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id).single();
    if (roleData?.role !== "admin") return jsonRes({ error: "Admin only" }, 403);
  }

  const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
  if (!imoviewApiKey) return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);

  // Parse optional params: start_page, max_pages, deactivate
  let params: { start_page?: number; max_pages?: number; deactivate?: boolean } = {};
  try {
    const body = await req.text();
    if (body) params = JSON.parse(body);
  } catch { /* no body is fine */ }

  const startPage = params.start_page ?? 1;
  const maxPages = params.max_pages ?? 30; // ~600 properties per call
  const shouldDeactivate = params.deactivate ?? false;

  try {
    let allProperties: any[] = [];
    let page = startPage;
    const pageSize = 20;
    const endpoint = "/Imovel/RetornarImoveisDisponiveis";
    let totalCount = 0;
    let pagesProcessed = 0;

    do {
      console.log("[sync-properties] Fetching page", page);
      const res = await fetch(`${IMOVIEW_BASE}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "chave": imoviewApiKey, "Accept": "application/json" },
        body: JSON.stringify({ numeroPagina: page, numeroRegistros: pageSize }),
      });

      if (!res.ok) {
        console.error("[sync-properties] Page", page, "error:", res.status);
        break;
      }

      const data = await res.json();
      const lista = data?.lista ?? data?.Lista ?? [];
      totalCount = data?.quantidade ?? data?.Quantidade ?? 0;

      if (page === startPage) {
        console.log("[sync-properties] Total available:", totalCount);
      }

      allProperties = allProperties.concat(lista);
      console.log("[sync-properties] Page", page, "got", lista.length, "accumulated:", allProperties.length);

      pagesProcessed++;
      if (lista.length < pageSize) break;
      page++;
      if (pagesProcessed >= maxPages) break;
    } while (true);

    if (allProperties.length === 0) {
      return jsonRes({ success: true, synced: 0, message: "Nenhum imóvel nesta faixa de páginas" });
    }

    // Map and batch upsert
    const records = allProperties.map(mapProperty).filter(Boolean) as any[];
    console.log("[sync-properties] Mapped", records.length, "valid records, upserting...");

    let upserted = 0;
    let errored = 0;
    const BATCH_SIZE = 100;

    for (let i = 0; i < records.length; i += BATCH_SIZE) {
      const batch = records.slice(i, i + BATCH_SIZE);
      const { error } = await supabaseAdmin
        .from("imoview_properties")
        .upsert(batch, { onConflict: "imoview_code", ignoreDuplicates: false });

      if (error) {
        console.error("[sync-properties] Batch error at", i, ":", error.message);
        errored += batch.length;
      } else {
        upserted += batch.length;
      }
    }

    // Deactivation: only run on final call
    let deactivatedCount = 0;
    if (shouldDeactivate && records.length > 0) {
      const syncedCodes = records.map(r => r.imoview_code);
      // We need ALL synced codes (from current sync run), not just this batch
      // Use synced_at timestamp to identify recently synced
      const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString(); // 10 min ago
      const { data: activeCodes } = await supabaseAdmin
        .from("imoview_properties")
        .select("id, imoview_code, synced_at")
        .eq("status", "active");

      if (activeCodes) {
        const toDeactivate = activeCodes
          .filter(p => p.synced_at < cutoff) // not synced in this run
          .map(p => p.id);

        for (let i = 0; i < toDeactivate.length; i += 500) {
          await supabaseAdmin
            .from("imoview_properties")
            .update({ status: "inactive", updated_at: new Date().toISOString() })
            .in("id", toDeactivate.slice(i, i + 500));
        }
        deactivatedCount = toDeactivate.length;
        if (deactivatedCount > 0) {
          console.log("[sync-properties] Deactivated", deactivatedCount);
        }
      }
    }

    const hasMore = pagesProcessed >= maxPages && allProperties.length > 0;
    const nextPage = hasMore ? page + 1 : null;

    // Log
    await supabaseAdmin.from("integration_sync_logs").insert({
      integration: "imoview_properties",
      status: hasMore ? "partial" : "success",
      triggered_by: null,
      items_processed: allProperties.length,
      items_created: 0,
      items_updated: upserted,
      items_errored: errored,
      finished_at: new Date().toISOString(),
    });

    console.log("[sync-properties] DONE! upserted:", upserted, "errored:", errored, "hasMore:", hasMore, "nextPage:", nextPage);
    return jsonRes({ 
      success: true, 
      total_api: totalCount,
      processed: allProperties.length, 
      upserted, 
      errored, 
      deactivated: deactivatedCount,
      has_more: hasMore, 
      next_page: nextPage 
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao sincronizar imóveis";
    console.error("[sync-properties] error:", message);
    return jsonRes({ error: message }, 500);
  }
});
