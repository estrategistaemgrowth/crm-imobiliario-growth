import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function xmlEscape(value: string | number | null | undefined): string {
  if (value == null) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeText(value: string | null | undefined, maxLength?: number): string {
  if (!value) return "";
  const normalized = value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  return maxLength ? normalized.slice(0, maxLength) : normalized;
}

function extractPhotos(photos: unknown): string[] {
  if (!Array.isArray(photos)) return [];
  return photos
    .map((photo: any) => {
      if (typeof photo === "string") return photo;
      return photo?.url || photo?.Url || photo?.imagem || photo?.Imagem || "";
    })
    .filter((url): url is string => /^https?:\/\//i.test(url));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: properties, error } = await supabase
      .from("imoview_properties")
      .select("*")
      .eq("status", "active")
      .neq("transaction_type", "Aluguel")
      .gt("price", 0)
      .order("synced_at", { ascending: false });

    if (error) throw error;

    const items: string[] = [];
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
      if (detailDesc) descParts.push(detailDesc);
      const description = normalizeText(descParts.join(". ") || "Imóvel disponível para venda", 5000);

      const link = `${Deno.env.get("PUBLIC_SITE_URL") ?? ""}/catalog/imovel/${prop.imoview_code}`;
      const price = Number(prop.price).toFixed(2);

      // Product type hierarchy like the reference feed
      const productType = [prop.property_type, prop.neighborhood, prop.city]
        .filter(Boolean)
        .join(" &gt; ");

      const additionalImages = photos.slice(1, 10).map(
        (url) => `                 <g:additional_image_link>${xmlEscape(url)}</g:additional_image_link>`,
      ).join("\n");

      items.push(`<item>
                 <g:id>${xmlEscape(prop.imoview_code)}</g:id>
                 <g:title>${xmlEscape(title)}</g:title>
                 <g:link>${xmlEscape(link)}</g:link>
                 <g:price>${price} BRL</g:price>
                 <g:description>${xmlEscape(description)}</g:description>
                 <g:image_link>${xmlEscape(photos[0])}</g:image_link>
${additionalImages}
                 <g:product_type>${productType}</g:product_type>
                 <g:availability>in stock</g:availability>
                 <g:mpn>${xmlEscape(prop.imoview_code)}</g:mpn>
                 <g:condition>new</g:condition>
                 <g:brand>${Deno.env.get("BRAND_NAME") ?? "Sua Imobiliária"}</g:brand>
                 <g:custom_label_0>${xmlEscape(prop.property_type)}</g:custom_label_0>
                 <g:custom_label_1>${xmlEscape(prop.neighborhood)}</g:custom_label_1>
                 <g:custom_label_2>${xmlEscape(prop.city)}</g:custom_label_2>
                 <g:custom_label_3>${prop.bedrooms != null ? prop.bedrooms : ""}</g:custom_label_3>
                 <g:custom_label_4>${prop.area != null ? prop.area : ""}</g:custom_label_4>
                 </item>`);
    }

    console.log(`[meta-catalog-feed-commerce] total=${properties?.length ?? 0} exported=${items.length} skipped_no_photo=${skipped}`);

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
<channel><title>${Deno.env.get("BRAND_NAME") ?? "Sua Imobiliária"}</title>
<link>${Deno.env.get("PUBLIC_SITE_URL") ?? ""}</link>
<description>Catálogo de imóveis à venda - ${Deno.env.get("BRAND_NAME") ?? "Sua Imobiliária"}</description>${items.join("\n")}
</channel>
</rss>`;

    return new Response(xml, {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (err) {
    console.error("[meta-catalog-feed-commerce] Error:", err);
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
