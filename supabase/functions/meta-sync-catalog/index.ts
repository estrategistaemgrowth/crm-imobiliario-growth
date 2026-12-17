import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function extractPhotos(photos: unknown): string[] {
  if (!Array.isArray(photos)) return [];
  return photos
    .map((photo: any) => {
      if (typeof photo === "string") return photo;
      return photo?.url || photo?.Url || photo?.imagem || photo?.Imagem || "";
    })
    .filter((url): url is string => /^https?:\/\//i.test(url));
}

function normalizeText(value: string | null | undefined, maxLength?: number): string {
  if (!value) return "";
  const normalized = value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  return maxLength ? normalized.slice(0, maxLength) : normalized;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Accept catalog_id from request body, fallback to env var
  let catalogId = Deno.env.get("META_COMMERCE_CATALOG_ID");
  const accessToken = Deno.env.get("META_LEADGEN_PAGE_TOKEN");

  try {
    const body = await req.json().catch(() => ({}));
    if (body?.catalog_id) {
      catalogId = body.catalog_id;
    }
  } catch {}

  if (!catalogId || !accessToken) {
    return new Response(
      JSON.stringify({ error: "catalog_id ou META_LEADGEN_PAGE_TOKEN não configurados" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Fetch active sale properties with photos and price
    const { data: properties, error } = await supabase
      .from("imoview_properties")
      .select("*")
      .eq("status", "active")
      .neq("transaction_type", "Aluguel")
      .gt("price", 0)
      .order("synced_at", { ascending: false });

    if (error) throw error;

    const requests: any[] = [];
    let skipped = 0;

    for (const prop of properties || []) {
      const photos = extractPhotos(prop.photos);
      if (photos.length === 0) { skipped++; continue; }

      const details = prop.details && typeof prop.details === "object"
        ? prop.details as Record<string, unknown>
        : {};

      const title = normalizeText(
        [prop.property_type, prop.neighborhood, prop.city].filter(Boolean).join(" - "),
        150,
      ) || `Imóvel ${prop.imoview_code}`;

      const descParts: string[] = [];
      if (prop.property_type) descParts.push(prop.property_type);
      if (prop.bedrooms) descParts.push(`${prop.bedrooms} quartos`);
      if (prop.bathrooms) descParts.push(`${prop.bathrooms} banheiros`);
      if (prop.area) descParts.push(`${prop.area}m²`);
      if (prop.parking_spots) descParts.push(`${prop.parking_spots} vagas`);
      const detailDesc = (details.descricao as string) || (details.description as string) || "";
      if (detailDesc) descParts.push(normalizeText(detailDesc, 4000));
      const description = descParts.join(". ") || "Imóvel disponível para venda";

      const link = `${Deno.env.get("PUBLIC_SITE_URL") ?? ""}/catalog/imovel/${prop.imoview_code}`;
      const price = Math.round(Number(prop.price) * 100); // Meta expects price in cents

      const productData: Record<string, any> = {
        retailer_id: String(prop.imoview_code),
        availability: "in stock",
        condition: "new",
        name: title,
        description: description,
        url: link,
        image_url: photos[0],
        price: `${price}`,
        currency: "BRL",
        brand: Deno.env.get("BRAND_NAME") ?? "Sua Imobiliária",
        category: "Property > Real Estate",
      };

      // Additional images (up to 10)
      if (photos.length > 1) {
        productData.additional_image_urls = JSON.stringify(photos.slice(1, 10));
      }

      // Custom labels
      if (prop.property_type) productData.custom_label_0 = prop.property_type;
      if (prop.neighborhood) productData.custom_label_1 = prop.neighborhood;
      if (prop.city) productData.custom_label_2 = prop.city;
      if (prop.bedrooms != null) productData.custom_label_3 = String(prop.bedrooms);
      if (prop.area != null) productData.custom_label_4 = String(prop.area);

      requests.push({
        method: "UPDATE",
        retailer_id: String(prop.imoview_code),
        data: productData,
      });
    }

    console.log(`[meta-sync-catalog] total=${properties?.length ?? 0} to_sync=${requests.length} skipped=${skipped}`);

    if (requests.length === 0) {
      return new Response(
        JSON.stringify({ ok: true, synced: 0, skipped, message: "No properties to sync" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Meta Batch API supports up to 5000 items per request
    const BATCH_SIZE = 4999;
    const results: any[] = [];

    for (let i = 0; i < requests.length; i += BATCH_SIZE) {
      const batch = requests.slice(i, i + BATCH_SIZE);

      const formData = new FormData();
      formData.append("access_token", accessToken);
      formData.append("item_type", "PRODUCT_ITEM");
      formData.append("requests", JSON.stringify(batch));

      const metaRes = await fetch(
        `https://graph.facebook.com/v21.0/${catalogId}/items_batch`,
        { method: "POST", body: formData },
      );

      const metaData = await metaRes.json();
      console.log(`[meta-sync-catalog] batch ${Math.floor(i / BATCH_SIZE) + 1}: status=${metaRes.status}`, JSON.stringify(metaData));

      results.push({
        batch: Math.floor(i / BATCH_SIZE) + 1,
        count: batch.length,
        status: metaRes.status,
        response: metaData,
      });
    }

    // Log sync
    const totalSent = requests.length;
    const hasErrors = results.some((r) => r.status !== 200);

    await supabase.from("meta_catalog_sync_log").insert({
      catalog_id: catalogId,
      properties_sent: totalSent,
      properties_errors: hasErrors ? 1 : 0,
      status: hasErrors ? "partial" : "success",
      details: { results, skipped },
    });

    return new Response(
      JSON.stringify({ ok: true, synced: totalSent, skipped, batches: results.length, results }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[meta-sync-catalog] Error:", err);
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
