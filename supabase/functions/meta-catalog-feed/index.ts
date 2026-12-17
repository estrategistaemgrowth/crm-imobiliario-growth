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

function parseNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const normalized = String(value).replace(/\./g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseCoordinate(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function parseYearBuilt(value: unknown): number | null {
  if (value == null || value === "") return null;
  const digits = String(value).match(/\d{4}/)?.[0];
  if (!digits) return null;
  const year = Number(digits);
  const currentYear = new Date().getFullYear() + 1;
  return year >= 1800 && year <= currentYear ? year : null;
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

function mapPropertyType(propertyType: string | null | undefined): string | null {
  const type = (propertyType || "").toLowerCase();

  if (!type) return null;
  if (
    type.includes("apartamento") ||
    type.includes("cobertura") ||
    type.includes("flat") ||
    type.includes("studio") ||
    type.includes("loft")
  ) {
    return "apartment";
  }

  if (
    type.includes("casa") ||
    type.includes("sobrado") ||
    type.includes("geminado") ||
    type.includes("triplex") ||
    type.includes("duplex")
  ) {
    return "house";
  }

  if (type.includes("terreno") || type.includes("lote")) {
    return "land";
  }

  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: properties, error } = await supabase
      .from("imoview_properties")
      .select("*")
      .eq("status", "active")
      .neq("transaction_type", "Aluguel")
      .gt("price", 0)
      .order("synced_at", { ascending: false });

    if (error) throw error;

    const listings: string[] = [];
    let skippedNoPhoto = 0;
    let skippedNoCoordinates = 0;
    let skippedNoAddress = 0;

    for (const property of properties || []) {
      const details = property.details && typeof property.details === "object"
        ? property.details as Record<string, unknown>
        : {};

      const photos = extractPhotos(property.photos);
      if (photos.length === 0) {
        skippedNoPhoto += 1;
        continue;
      }

      const latitude = parseCoordinate(details.latitude ?? details.lat);
      const longitude = parseCoordinate(details.longitude ?? details.lng);
      if (latitude == null || longitude == null) {
        skippedNoCoordinates += 1;
        continue;
      }

      const streetAddress = normalizeText(property.address || [property.neighborhood, property.city, property.state].filter(Boolean).join(", "), 250);
      const city = normalizeText(property.city, 100);
      const region = normalizeText(property.state, 100);
      const postalCode = normalizeText((details.cep as string | undefined) || "", 20);
      const neighborhood = normalizeText(property.neighborhood, 100);

      if (!streetAddress || !city || !region) {
        skippedNoAddress += 1;
        continue;
      }

      const description = normalizeText(
        (details.descricao as string | undefined) ||
          (details.description as string | undefined) ||
          [property.property_type, property.neighborhood, property.city].filter(Boolean).join(" - ") ||
          "Imóvel disponível para venda",
        5000,
      );

      const name = normalizeText(
        [property.property_type, property.neighborhood, property.imoview_code]
          .filter(Boolean)
          .join(" | "),
        200,
      );

      const propertyType = mapPropertyType(property.property_type);
      const yearBuilt = parseYearBuilt(details.anoconstrucao ?? details.ano_construcao ?? details.year_built);
      const bedrooms = parseNumber(property.bedrooms);
      const bathrooms = parseNumber(property.bathrooms);
      const areaSize = parseNumber(property.area);
      const itemUrl = `${Deno.env.get("PUBLIC_SITE_URL") ?? ""}/catalog/imovel/${property.imoview_code}`;

      const imageNodes = photos.slice(0, 20).map((photoUrl, index) => `
    <image>
      <url>${xmlEscape(photoUrl)}</url>
      ${index === 0 ? "<tag>primary</tag>" : "<tag>image</tag>"}
    </image>`).join("");

      const optionalFields = [
        neighborhood ? `\n    <neighborhood>${xmlEscape(neighborhood)}</neighborhood>` : "",
        bedrooms != null ? `\n    <num_beds>${bedrooms}</num_beds>` : "",
        bathrooms != null ? `\n    <num_baths>${bathrooms}</num_baths>` : "",
        areaSize != null ? `\n    <area_size>${areaSize}</area_size>\n    <area_unit>sq_m</area_unit>` : "",
        propertyType ? `\n    <property_type>${xmlEscape(propertyType)}</property_type>` : "",
        yearBuilt != null ? `\n    <year_built>${yearBuilt}</year_built>` : "",
      ].join("");

      listings.push(`  <listing>
    <home_listing_id>${xmlEscape(property.imoview_code)}</home_listing_id>
    <name>${xmlEscape(name || `Imóvel ${property.imoview_code}`)}</name>
    <availability>for_sale</availability>
    <description>${xmlEscape(description)}</description>
    <address format="simple">
      <component name="addr1">${xmlEscape(streetAddress)}</component>
      <component name="city">${xmlEscape(city)}</component>
      <component name="region">${xmlEscape(region)}</component>
      <component name="country">BR</component>${postalCode ? `
      <component name="postal_code">${xmlEscape(postalCode)}</component>` : ""}
    </address>
    <latitude>${latitude}</latitude>
    <longitude>${longitude}</longitude>${imageNodes}
    <num_units>1</num_units>
    <price>${Number(property.price).toFixed(2)} BRL</price>
    <url>${xmlEscape(itemUrl)}</url>${optionalFields}
  </listing>`);
    }

    console.log(
      `[meta-catalog-feed] total=${properties?.length ?? 0} exported=${listings.length} skipped_no_photo=${skippedNoPhoto} skipped_no_coordinates=${skippedNoCoordinates} skipped_no_address=${skippedNoAddress}`,
    );

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<listings>
  <title>Pulse Home Listings Feed</title>
  <link rel="self" href="${Deno.env.get("PUBLIC_SITE_URL") ?? ""}/catalog/imovel" />
${listings.join("\n")}
</listings>`;

    return new Response(xml, {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": "inline; filename=meta-home-listings.xml",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (err) {
    console.error("[meta-catalog-feed] Error:", err);
    const message = err instanceof Error ? err.message : "Unknown error";

    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});