import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface AnalysisResult {
  interest_type: string | null;
  transaction_type: string | null;
  price_range: string | null;
  region: string | null;
  property_code: string | null;
  qualification: string;
  qualification_reason: string;
  detected_origin: string | null;
  tags: string[];
  summary: string;
  transcription: string | null;
  image_description: string | null;
}

interface SuggestedProperty {
  imoview_code: string;
  property_type: string | null;
  transaction_type: string | null;
  price: number | null;
  neighborhood: string | null;
  city: string | null;
  bedrooms: number | null;
  area: number | null;
}

function parsePriceRange(range: string | null): { min: number; max: number } | null {
  if (!range) return null;
  const r = range.toLowerCase().replace(/\s+/g, "");
  if (r.includes("até200k") || r.includes("ate200k")) return { min: 0, max: 200000 };
  if (r.includes("200k-400k") || r.includes("200k400k")) return { min: 200000, max: 400000 };
  if (r.includes("400k-600k") || r.includes("400k600k")) return { min: 400000, max: 600000 };
  if (r.includes("600k-1m") || r.includes("600k1m")) return { min: 600000, max: 1000000 };
  if (r.includes("acimade1m") || r.includes("acima1m")) return { min: 1000000, max: 999999999 };
  return null;
}

function buildRegionFilters(region: string | null): string[] {
  if (!region) return [];
  const normalized = region
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Split by comma to separate neighborhood from city (e.g. "Jardim América, Campinas")
  const parts = normalized
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  if (parts.length >= 2) {
    // First part is neighborhood, second is city - prioritize neighborhood
    return [
      `neighborhood.ilike.%${parts[0]}%`,
      `city.ilike.%${parts[1]}%`,
    ];
  }

  // Single term - try both neighborhood and city, but also try sub-parts
  const chunks = normalized
    .split(/[\-/]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3)
    .slice(0, 3);

  const terms = chunks.length > 0 ? chunks : [normalized];
  return terms.flatMap((term) => [
    `neighborhood.ilike.%${term}%`,
    `city.ilike.%${term}%`,
  ]);
}

async function findSuggestedProperties(
  supabase: any,
  analysis: AnalysisResult
): Promise<SuggestedProperty[]> {
  const results: SuggestedProperty[] = [];
  const seenCodes = new Set<string>();
  let refTransactionType: string | null = null; // inherited from reference property

  // Priority 1: If property_code found, fetch it and find similar
  if (analysis.property_code) {
    const { data: refProp } = await supabase
      .from("imoview_properties")
      .select("imoview_code, property_type, transaction_type, price, neighborhood, city, bedrooms, area")
      .eq("imoview_code", analysis.property_code)
      .eq("status", "active")
      .maybeSingle();

    if (refProp) {
      results.push(refProp);
      seenCodes.add(refProp.imoview_code);
      refTransactionType = refProp.transaction_type; // save for fallback queries

      // Find similar: same transaction_type, same property_type, ±30% price, same city/neighborhood, similar size
      let similarQ = supabase
        .from("imoview_properties")
        .select("imoview_code, property_type, transaction_type, price, neighborhood, city, bedrooms, area")
        .eq("status", "active")
        .neq("imoview_code", analysis.property_code);

      // CRITICAL: always match transaction_type (Venda/Aluguel) from the reference property
      if (refProp.transaction_type) {
        similarQ = similarQ.eq("transaction_type", refProp.transaction_type);
      }
      if (refProp.property_type) similarQ = similarQ.eq("property_type", refProp.property_type);
      // Prefer same neighborhood first, fallback to city
      if (refProp.neighborhood) {
        similarQ = similarQ.or(`neighborhood.ilike.%${refProp.neighborhood}%,city.ilike.%${refProp.city ?? ""}%`);
      } else if (refProp.city) {
        similarQ = similarQ.ilike("city", `%${refProp.city}%`);
      }
      if (refProp.price) {
        similarQ = similarQ
          .gte("price", Math.round(refProp.price * 0.7))
          .lte("price", Math.round(refProp.price * 1.3));
      }
      if (refProp.area && refProp.area > 0) {
        similarQ = similarQ
          .gte("area", Math.round(refProp.area * 0.7))
          .lte("area", Math.round(refProp.area * 1.3));
      }

      const { data: similar } = await similarQ.limit(6);
      (similar ?? []).forEach((p: any) => {
        if (!seenCodes.has(p.imoview_code)) {
          results.push(p);
          seenCodes.add(p.imoview_code);
        }
      });

      // Broaden step 1: keep city but drop neighborhood/area constraints, widen price
      if (results.length < 5 && refProp.transaction_type) {
        let broadQ = supabase
          .from("imoview_properties")
          .select("imoview_code, property_type, transaction_type, price, neighborhood, city, bedrooms, area")
          .eq("status", "active")
          .neq("imoview_code", analysis.property_code)
          .eq("transaction_type", refProp.transaction_type);

        // KEEP city filter to prioritize same region
        if (refProp.city) {
          broadQ = broadQ.ilike("city", `%${refProp.city}%`);
        }
        if (refProp.price) {
          broadQ = broadQ
            .gte("price", Math.round(refProp.price * 0.5))
            .lte("price", Math.round(refProp.price * 2.0));
        }
        const { data: broadSimilar } = await broadQ.limit(5);
        (broadSimilar ?? []).forEach((p: any) => {
          if (!seenCodes.has(p.imoview_code) && results.length < 5) {
            results.push(p);
            seenCodes.add(p.imoview_code);
          }
        });
      }

      // Broaden step 2: drop city, keep transaction_type + property_type + price (last resort for property_code matches)
      if (results.length < 3 && refProp.transaction_type) {
        let broadQ2 = supabase
          .from("imoview_properties")
          .select("imoview_code, property_type, transaction_type, price, neighborhood, city, bedrooms, area")
          .eq("status", "active")
          .neq("imoview_code", analysis.property_code)
          .eq("transaction_type", refProp.transaction_type);

        if (refProp.property_type) broadQ2 = broadQ2.eq("property_type", refProp.property_type);
        if (refProp.price) {
          broadQ2 = broadQ2
            .gte("price", Math.round(refProp.price * 0.5))
            .lte("price", Math.round(refProp.price * 2.0));
        }
        const { data: broadSimilar2 } = await broadQ2.limit(5);
        (broadSimilar2 ?? []).forEach((p: any) => {
          if (!seenCodes.has(p.imoview_code) && results.length < 5) {
            results.push(p);
            seenCodes.add(p.imoview_code);
          }
        });
      }
    }
  }

  // Priority 2: Region + price + type
  if (results.length < 5 && (analysis.region || analysis.price_range || analysis.interest_type)) {
    let q = supabase
      .from("imoview_properties")
      .select("imoview_code, property_type, transaction_type, price, neighborhood, city, bedrooms, area")
      .eq("status", "active");

    if (analysis.region) {
      const regionFilters = buildRegionFilters(analysis.region);
      if (regionFilters.length > 0) {
        q = q.or(regionFilters.join(","));
      }
    }

    const priceRange = parsePriceRange(analysis.price_range);
    if (priceRange) {
      q = q.gte("price", priceRange.min).lte("price", priceRange.max);
    }

    if (analysis.interest_type) {
      // Check if there are multiple property types of interest from tags
      const typeMap: Record<string, string> = {
        geminado: "Geminado", casa: "Casa", apartamento: "Apartamento",
        terreno: "Terreno", comercial: "Sala Comercial", kitnet: "Kitnet",
        cobertura: "Cobertura", chacara: "Chácara", sobrado: "Sobrado",
      };
      const matchedTypes = (analysis.tags ?? [])
        .map(t => typeMap[t.toLowerCase()])
        .filter(Boolean);
      
      if (matchedTypes.length > 1) {
        // Multiple types (e.g. casa + geminado): use OR filter
        const typeFilters = matchedTypes.map(t => `property_type.ilike.%${t}%`);
        q = q.or(typeFilters.join(","));
      } else {
        q = q.ilike("property_type", `%${analysis.interest_type}%`);
      }
    }

    // Use reference property's transaction_type if AI didn't detect one
    const effectiveTxType = analysis.transaction_type || (refTransactionType ? (refTransactionType === "Venda" ? "compra" : "aluguel") : null);
    if (effectiveTxType) {
      const txMap: Record<string, string> = { compra: "Venda", aluguel: "Aluguel", investimento: "Venda" };
      const mapped = txMap[effectiveTxType];
      if (mapped) q = q.eq("transaction_type", mapped);
    }

    const { data: matched } = await q.limit(5);
    (matched ?? []).forEach((p: any) => {
      if (!seenCodes.has(p.imoview_code) && results.length < 5) {
        results.push(p);
        seenCodes.add(p.imoview_code);
      }
    });
  }

  // Priority 3: Broader fallback - price + type only
  if (results.length < 3 && (analysis.price_range || analysis.interest_type)) {
    let q = supabase
      .from("imoview_properties")
      .select("imoview_code, property_type, transaction_type, price, neighborhood, city, bedrooms, area")
      .eq("status", "active");

    const priceRange = parsePriceRange(analysis.price_range);
    if (priceRange) {
      q = q.gte("price", priceRange.min).lte("price", priceRange.max);
    }
    if (analysis.interest_type) {
      q = q.ilike("property_type", `%${analysis.interest_type}%`);
    }

    // Also filter by transaction_type from reference property
    const effectiveTx3 = refTransactionType || (analysis.transaction_type ? ({ compra: "Venda", aluguel: "Aluguel", investimento: "Venda" } as Record<string, string>)[analysis.transaction_type] : null);
    if (effectiveTx3) q = q.eq("transaction_type", effectiveTx3);

    const { data: fallback } = await q.limit(5);
    (fallback ?? []).forEach((p: any) => {
      if (!seenCodes.has(p.imoview_code) && results.length < 5) {
        results.push(p);
        seenCodes.add(p.imoview_code);
      }
    });
  }

  // Priority 4: Final fallback by transaction/city to avoid empty recommendations
  if (results.length === 0) {
    let q = supabase
      .from("imoview_properties")
      .select("imoview_code, property_type, transaction_type, price, neighborhood, city, bedrooms, area")
      .eq("status", "active");

    const effectiveTx4 = refTransactionType || (analysis.transaction_type ? ({ compra: "Venda", aluguel: "Aluguel", investimento: "Venda" } as Record<string, string>)[analysis.transaction_type] : null);
    if (effectiveTx4) {
      q = q.eq("transaction_type", effectiveTx4);
    }

    const regionFilters = buildRegionFilters(analysis.region);
    if (regionFilters.length > 0) {
      q = q.or(regionFilters.join(","));
    }

    const { data: broader } = await q.order("updated_at", { ascending: false }).limit(5);
    (broader ?? []).forEach((p: any) => {
      if (!seenCodes.has(p.imoview_code) && results.length < 5) {
        results.push(p);
        seenCodes.add(p.imoview_code);
      }
    });
  }

  return results.slice(0, 5);
}

// ─── Media Helpers ───────────────────────────────────────────────────────────

async function downloadMediaAsBase64(url: string, maxSizeMB = 5): Promise<{ base64: string; mimeType: string } | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
      console.warn(`[ai-lead-analyzer] Failed to download media: ${res.status}`);
      return null;
    }

    const contentType = res.headers.get("content-type") ?? "application/octet-stream";
    const buffer = await res.arrayBuffer();
    
    if (buffer.byteLength > maxSizeMB * 1024 * 1024) {
      console.warn(`[ai-lead-analyzer] Media too large: ${(buffer.byteLength / 1024 / 1024).toFixed(1)}MB`);
      return null;
    }

    // Convert ArrayBuffer to base64
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);

    return { base64, mimeType: contentType };
  } catch (err) {
    console.warn("[ai-lead-analyzer] Media download error:", err);
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { message_text, push_name, phone, lead_id, image_url, audio_url } = await req.json();

    const hasText = message_text && message_text.trim().length >= 3;
    const hasMedia = image_url || audio_url;

    if (!hasText && !hasMedia) {
      return new Response(JSON.stringify({ success: false, reason: "no_analyzable_content" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("[ai-lead-analyzer] LOVABLE_API_KEY not configured");
      return new Response(JSON.stringify({ success: false, reason: "no_api_key" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ─── Fetch full WhatsApp conversation history for richer context ──────
    let conversationHistory = "";
    if (lead_id) {
      const supabaseForHistory = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false } }
      );

      // Get lead's remote_jid and phone for message lookup
      const { data: lead } = await supabaseForHistory
        .from("leads")
        .select("phone, whatsapp_remote_jid")
        .eq("id", lead_id)
        .maybeSingle();

      if (lead) {
        // Build query to fetch all text messages (up to 100 most recent)
        let msgQuery = supabaseForHistory
          .from("whatsapp_messages")
          .select("message_text, from_me, created_at, push_name")
          .not("message_text", "is", null)
          .order("created_at", { ascending: true })
          .limit(100);

        // Try by lead_id first, then remote_jid, then phone suffix
        const { data: msgsByLead } = await msgQuery.eq("lead_id", lead_id);

        let allMessages = msgsByLead ?? [];

        if (allMessages.length === 0 && lead.whatsapp_remote_jid) {
          const { data: msgsByJid } = await supabaseForHistory
            .from("whatsapp_messages")
            .select("message_text, from_me, created_at, push_name")
            .not("message_text", "is", null)
            .eq("remote_jid", lead.whatsapp_remote_jid)
            .order("created_at", { ascending: true })
            .limit(100);
          allMessages = msgsByJid ?? [];
        }

        if (allMessages.length === 0 && lead.phone) {
          const phoneSuffix = lead.phone.replace(/\D/g, "").slice(-8);
          if (phoneSuffix.length >= 8) {
            const { data: msgsByPhone } = await supabaseForHistory
              .from("whatsapp_messages")
              .select("message_text, from_me, created_at, push_name")
              .not("message_text", "is", null)
              .ilike("remote_jid", `%${phoneSuffix}%`)
              .order("created_at", { ascending: true })
              .limit(100);
            allMessages = msgsByPhone ?? [];
          }
        }

        if (allMessages.length > 0) {
          conversationHistory = allMessages
            .filter((m: any) => m.message_text && m.message_text.trim().length > 0)
            .map((m: any) => {
              const sender = m.from_me ? "CORRETOR" : (m.push_name || "LEAD");
              return `[${sender}]: ${m.message_text}`;
            })
            .join("\n");
          console.log(`[ai-lead-analyzer] Loaded ${allMessages.length} messages for context (lead: ${lead_id})`);
        }
      }
    }

    // Download media if present
    let imageMedia: { base64: string; mimeType: string } | null = null;
    let audioMedia: { base64: string; mimeType: string } | null = null;

    if (image_url) {
      console.log("[ai-lead-analyzer] Downloading image for analysis...");
      imageMedia = await downloadMediaAsBase64(image_url);
      if (imageMedia) {
        console.log(`[ai-lead-analyzer] Image downloaded: ${imageMedia.mimeType}, ${(imageMedia.base64.length * 0.75 / 1024).toFixed(0)}KB`);
      }
    }

    if (audio_url) {
      console.log("[ai-lead-analyzer] Downloading audio for transcription...");
      audioMedia = await downloadMediaAsBase64(audio_url, 10); // allow up to 10MB for audio
      if (audioMedia) {
        console.log(`[ai-lead-analyzer] Audio downloaded: ${audioMedia.mimeType}, ${(audioMedia.base64.length * 0.75 / 1024).toFixed(0)}KB`);
      }
    }

    // If we only had media URLs but both downloads failed, skip
    if (!hasText && !imageMedia && !audioMedia) {
      console.warn("[ai-lead-analyzer] Media download failed, no text fallback");
      return new Response(JSON.stringify({ success: false, reason: "media_download_failed" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const historyBlock = conversationHistory
      ? `\n\nHISTÓRICO COMPLETO DA CONVERSA (mensagens anteriores até agora):\n---\n${conversationHistory}\n---\nUse TODO o histórico acima para entender melhor o perfil do lead, o que ele já discutiu, objeções levantadas, preferências mencionadas ao longo do tempo, e qualquer detalhe que ajude na qualificação.\n`
      : "";

    const systemPrompt = `Você é um assistente de análise de leads imobiliários. Analise a mensagem recebida via WhatsApp e extraia informações estruturadas.
${historyBlock}
${audioMedia ? "IMPORTANTE: O lead enviou um ÁUDIO. Transcreva o conteúdo do áudio e analise como se fosse texto.\n" : ""}${imageMedia ? "IMPORTANTE: O lead enviou uma IMAGEM. Analise o conteúdo visual (pode ser print de imóvel, localização, documento, etc.) e extraia informações relevantes.\n" : ""}
REGRAS:
- Responda APENAS com a tool call, sem texto adicional.
- Para qualification: "quente" = lead demonstra urgência, menciona valores específicos, pede visita, ou está pronto para comprar/alugar. "morno" = demonstra interesse mas sem urgência. "frio" = mensagem genérica, só curiosidade, ou sem contexto claro de interesse.
- Para detected_origin: tente identificar de onde o lead veio. Ex: "vi no portal ZAP/OLX" → "portal", "fulano indicou" → "indicacao", "vi no Instagram/Facebook" → "campanha", "vi no site" → "site". Se não identificável → null.
- Para property_code: procure padrões como "AP-1234", "CS-567", "código 1234", "ref 1234", "imóvel 1234". Se não encontrar → null.
- Para transaction_type: considere a intenção ATUAL do cliente, não apenas palavras isoladas ou o anúncio encaminhado. Se ele mencionar aluguel no passado e perguntar se o imóvel "está à venda", "ainda vende" ou demonstrar compra/financiamento, classifique como "compra", nunca como "aluguel".
- Um anúncio, imagem ou texto encaminhado de imóvel para aluguel não prova interesse em locação. Só classifique como "aluguel" quando o próprio cliente manifestar claramente que deseja alugar.
- Para price_range: categorize em "até 200k", "200k-400k", "400k-600k", "600k-1M", "acima de 1M" ou null se não mencionado.
- Para region: MUITO IMPORTANTE — extraia o BAIRRO ou localidade mais específica mencionada, NÃO a cidade. Exemplos: "quero no jardim américa" → "Jardim América", "centro da cidade" → "Centro", "bairro vila nova" → "Vila Nova". Se o lead mencionar um bairro/localidade dentro de uma cidade, priorize SEMPRE o bairro/localidade. Só use a cidade se nenhum bairro for mencionado. Combine bairro e cidade separados por vírgula se ambos forem mencionados (ex: "Jardim América, Campinas").
- Para tags: liste tags relevantes como ["apartamento", "financiamento", "3quartos", "pet-friendly", etc.].
- summary: escreva um resumo de 1-2 frases sobre o que o lead busca.${audioMedia ? "\n- INCLUA a transcrição completa do áudio no campo transcription." : ""}${imageMedia ? "\n- INCLUA uma descrição do conteúdo da imagem no campo image_description." : ""}`;

    // Build multimodal user content
    const userContentParts: any[] = [];

    // Text part
    const textIntro = `Mensagem do lead${push_name ? ` (${push_name})` : ""}${phone ? ` - telefone: ${phone}` : ""}:`;
    
    if (hasText) {
      userContentParts.push({ type: "text", text: `${textIntro}\n\n"${message_text}"\n\nAnalise esta mensagem e extraia as informações do lead.` });
    } else if (audioMedia) {
      userContentParts.push({ type: "text", text: `${textIntro}\n\nO lead enviou um áudio. Transcreva o conteúdo e analise as informações do lead.` });
    } else if (imageMedia) {
      userContentParts.push({ type: "text", text: `${textIntro}\n\nO lead enviou uma imagem. Analise o conteúdo visual e extraia informações relevantes.` });
    }

    // Image part
    if (imageMedia) {
      userContentParts.push({
        type: "image_url",
        image_url: {
          url: `data:${imageMedia.mimeType};base64,${imageMedia.base64}`,
        },
      });
    }

    // Audio part (Gemini supports inline audio via data URL)
    if (audioMedia) {
      userContentParts.push({
        type: "input_audio",
        input_audio: {
          data: audioMedia.base64,
          format: audioMedia.mimeType.includes("ogg") ? "ogg" : audioMedia.mimeType.includes("mp3") ? "mp3" : "wav",
        },
      });
    }

    // ─── Resolve AI provider from settings ───────────────────────────────
    const supabaseForSettings = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } }
    );
    const { data: aiProviderSettings } = await supabaseForSettings
      .from("ai_settings")
      .select("key, value")
      .in("key", ["ai_provider", "ai_model", "ai_api_key"]);

    const providerMap: Record<string, string> = {};
    for (const s of aiProviderSettings ?? []) providerMap[s.key] = s.value;

    const aiProvider = providerMap["ai_provider"] || "lovable";
    const aiModel = providerMap["ai_model"] || "google/gemini-2.5-flash";
    const externalApiKey = providerMap["ai_api_key"] || "";

    let aiUrl = "https://ai.gateway.lovable.dev/v1/chat/completions";
    let aiAuthHeader = `Bearer ${LOVABLE_API_KEY}`;
    // OPTIMIZATION: Use cheaper model for text-only analysis (flash-lite), keep flash for media
    const hasMediaContent = imageMedia || audioMedia;
    const analyzerDefaultModel = hasMediaContent ? "google/gemini-2.5-flash" : "google/gemini-2.5-flash-lite";
    let resolvedModel = aiProvider === "lovable" ? analyzerDefaultModel : aiModel;

    if (aiProvider === "openai" && externalApiKey) {
      aiUrl = "https://api.openai.com/v1/chat/completions";
      aiAuthHeader = `Bearer ${externalApiKey}`;
      resolvedModel = aiModel.startsWith("gpt") ? aiModel : "gpt-4o-mini";
    } else if (aiProvider === "google" && externalApiKey) {
      aiUrl = `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`;
      aiAuthHeader = `Bearer ${externalApiKey}`;
      resolvedModel = aiModel.startsWith("gemini") ? aiModel : "gemini-2.5-flash-preview-05-20";
    } else if (aiProvider === "anthropic" && externalApiKey) {
      aiUrl = "https://api.anthropic.com/v1/messages";
      aiAuthHeader = `${externalApiKey}`; // anthropic uses x-api-key header
    }

    console.log(`[ai-lead-analyzer] Using provider: ${aiProvider}, model: ${resolvedModel}`);

    // ─── Tool schema for structured output ─────────────────────────────
    const classifySchema = {
      type: "object",
      properties: {
        interest_type: { type: "string", enum: ["apartamento", "casa", "terreno", "comercial", "kitnet", "cobertura", "chacara", "outro"], description: "Tipo de imóvel de interesse" },
        transaction_type: { type: "string", enum: ["compra", "aluguel", "investimento"], description: "Tipo de transação desejada" },
        price_range: { type: "string", enum: ["até 200k", "200k-400k", "400k-600k", "600k-1M", "acima de 1M"], description: "Faixa de preço mencionada ou inferida" },
        region: { type: "string", description: "Bairro ou localidade específica mencionada, com cidade separada por vírgula." },
        property_code: { type: "string", description: "Código do imóvel mencionado (ex: AP-1234)" },
        qualification: { type: "string", enum: ["quente", "morno", "frio"], description: "Nível de qualificação do lead" },
        qualification_reason: { type: "string", description: "Justificativa curta da qualificação" },
        detected_origin: { type: "string", enum: ["portal", "indicacao", "campanha", "site", "organico"], description: "Origem detectada do lead" },
        tags: { type: "array", items: { type: "string" }, description: "Tags relevantes inferidas da mensagem" },
        summary: { type: "string", description: "Resumo de 1-2 frases do que o lead busca" },
        transcription: { type: "string", description: "Transcrição do áudio enviado pelo lead (se aplicável)" },
        image_description: { type: "string", description: "Descrição do conteúdo da imagem enviada pelo lead (se aplicável)" },
      },
      required: ["qualification", "qualification_reason", "tags", "summary"],
      additionalProperties: false,
    };

    // ─── Build and send AI request ─────────────────────────────────────
    let response: Response;

    if (aiProvider === "anthropic" && externalApiKey) {
      const textContent = userContentParts.find((p: any) => p.type === "text")?.text || "";
      response = await fetch(aiUrl, {
        method: "POST",
        headers: {
          "x-api-key": externalApiKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: resolvedModel.startsWith("claude") ? resolvedModel : "claude-sonnet-4-20250514",
          max_tokens: 1024,
          system: systemPrompt,
          messages: [{ role: "user", content: textContent }],
          tools: [{
            name: "classify_lead",
            description: "Classifica e qualifica o lead baseado na mensagem do WhatsApp",
            input_schema: classifySchema,
          }],
          tool_choice: { type: "tool", name: "classify_lead" },
        }),
      });
    } else {
      response = await fetch(aiUrl, {
        method: "POST",
        headers: {
          Authorization: aiAuthHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: resolvedModel,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContentParts },
          ],
          tools: [{
            type: "function",
            function: {
              name: "classify_lead",
              description: "Classifica e qualifica o lead baseado na mensagem do WhatsApp",
              parameters: classifySchema,
            },
          }],
          tool_choice: { type: "function", function: { name: "classify_lead" } },
        }),
      });
    }

    if (!response.ok) {
      const errText = await response.text();
      console.error("[ai-lead-analyzer] AI error:", response.status, errText);

      if (response.status === 429) {
        return new Response(JSON.stringify({ success: false, reason: "rate_limited" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ success: false, reason: "payment_required" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: false, reason: "ai_error" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiResponse = await response.json();

    // Parse response (handle Anthropic vs OpenAI-compatible format)
    let toolCallArgs: string | null = null;
    if (aiProvider === "anthropic") {
      const toolBlock = aiResponse.content?.find((b: any) => b.type === "tool_use");
      toolCallArgs = toolBlock?.input ? JSON.stringify(toolBlock.input) : null;
    } else {
      const toolCall = aiResponse.choices?.[0]?.message?.tool_calls?.[0];
      toolCallArgs = toolCall?.function?.arguments ?? null;
    }

    if (!toolCallArgs) {
      console.error("[ai-lead-analyzer] No tool call in response");
      return new Response(JSON.stringify({ success: false, reason: "no_tool_call" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let analysis: AnalysisResult;
    let transcription: string | null = null;
    let imageDescription: string | null = null;
    try {
      const parsed = JSON.parse(toolCallArgs);
      transcription = parsed.transcription ?? null;
      imageDescription = parsed.image_description ?? null;
      analysis = {
        interest_type: parsed.interest_type ?? null,
        transaction_type: parsed.transaction_type ?? null,
        price_range: parsed.price_range ?? null,
        region: parsed.region ?? null,
        property_code: parsed.property_code ?? null,
        qualification: parsed.qualification ?? "frio",
        qualification_reason: parsed.qualification_reason ?? "",
        detected_origin: parsed.detected_origin ?? null,
        tags: parsed.tags ?? [],
        summary: parsed.summary ?? "",
        transcription,
        image_description: imageDescription,
      };
    } catch (e) {
      console.error("[ai-lead-analyzer] Failed to parse tool call:", e);
      return new Response(JSON.stringify({ success: false, reason: "parse_error" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // If lead_id provided, update the lead directly
    if (lead_id) {
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false } }
      );

      // Fetch existing lead data to inherit context from previous analyses
      const { data: existingLeadData } = await supabase
        .from("leads")
        .select("region, price_range, property_code, lead_tags, notes")
        .eq("id", lead_id)
        .maybeSingle();

      const updateFields: Record<string, any> = {};

      // Update fields only if new analysis found something; otherwise keep existing
      if (analysis.price_range) updateFields.price_range = analysis.price_range;
      if (analysis.region) updateFields.region = analysis.region;
      if (analysis.property_code) updateFields.property_code = analysis.property_code;
      if (analysis.tags.length > 0) updateFields.lead_tags = analysis.tags;
      if (analysis.detected_origin) updateFields.source_channel = analysis.detected_origin;

      // CRITICAL: Inherit existing lead context for property suggestions
      // so that follow-up messages (e.g. "pode ser geminado") don't lose the region/price context
      const enrichedAnalysis: AnalysisResult = {
        ...analysis,
        region: analysis.region || existingLeadData?.region || null,
        price_range: analysis.price_range || existingLeadData?.price_range || null,
        property_code: analysis.property_code || existingLeadData?.property_code || null,
      };

      // Merge tags from existing lead with new tags
      if (existingLeadData?.lead_tags && Array.isArray(existingLeadData.lead_tags)) {
        const mergedTags = [...new Set([...(existingLeadData.lead_tags as string[]), ...analysis.tags])];
        updateFields.lead_tags = mergedTags;
        enrichedAnalysis.tags = mergedTags;
      }

      // Infer interest_type from tags if not explicitly detected
      // This ensures tags like "geminado", "casa", "apartamento" are used for filtering
      if (!enrichedAnalysis.interest_type && enrichedAnalysis.tags.length > 0) {
        const typeMap: Record<string, string> = {
          geminado: "Geminado",
          casa: "Casa",
          apartamento: "Apartamento",
          terreno: "Terreno",
          comercial: "Sala Comercial",
          kitnet: "Kitnet",
          cobertura: "Cobertura",
          chacara: "Chácara",
          sobrado: "Sobrado",
        };
        for (const tag of enrichedAnalysis.tags) {
          const mapped = typeMap[tag.toLowerCase()];
          if (mapped) {
            enrichedAnalysis.interest_type = mapped;
            console.log(`[ai-lead-analyzer] Inferred interest_type "${mapped}" from tag "${tag}"`);
            break;
          }
        }
      }

      // Find suggested properties based on ENRICHED analysis (with inherited context)
      let suggestions: SuggestedProperty[] = [];
      try {
        suggestions = await findSuggestedProperties(supabase, enrichedAnalysis);
        if (suggestions.length > 0) {
          updateFields.ai_suggested_properties = suggestions;

          // Override region with actual property data when a property_code was matched
          if (enrichedAnalysis.property_code) {
            const refProp = suggestions.find(s => s.imoview_code === enrichedAnalysis.property_code);
            if (refProp) {
              const realRegion = [refProp.neighborhood, refProp.city].filter(Boolean).join(", ");
              if (realRegion) {
                updateFields.region = realRegion;
                enrichedAnalysis.region = realRegion;
                analysis.region = realRegion; // update for notes too
                console.log(`[ai-lead-analyzer] Overrode region to "${realRegion}" from property ${enrichedAnalysis.property_code}`);
              }
            }
          }
          console.log(`[ai-lead-analyzer] Found ${suggestions.length} property suggestions for lead ${lead_id} (enriched region: ${enrichedAnalysis.region})`);
        }
      } catch (err) {
        console.error("[ai-lead-analyzer] Error finding property suggestions:", err);
      }

      // Build enriched notes
      const noteParts: string[] = [];
      noteParts.push(`🤖 Análise IA:`);
      if (analysis.transcription) noteParts.push(`🎤 Transcrição do áudio: "${analysis.transcription}"`);
      if (analysis.image_description) noteParts.push(`📸 Imagem recebida: ${analysis.image_description}`);
      noteParts.push(`📊 Qualificação: ${analysis.qualification.toUpperCase()} — ${analysis.qualification_reason}`);
      if (analysis.interest_type) noteParts.push(`🏠 Tipo: ${analysis.interest_type}`);
      if (analysis.transaction_type) noteParts.push(`💰 Transação: ${analysis.transaction_type}`);
      if (analysis.price_range) noteParts.push(`💵 Faixa: ${analysis.price_range}`);
      if (analysis.region) noteParts.push(`📍 Região: ${analysis.region}`);
      if (analysis.property_code) noteParts.push(`🔑 Imóvel: ${analysis.property_code}`);
      if (analysis.detected_origin) noteParts.push(`📡 Origem: ${analysis.detected_origin}`);
      noteParts.push(`📝 ${analysis.summary}`);

      if (suggestions.length > 0) {
        const suggestionCodes = suggestions.map((s) => `[${s.imoview_code}]`).join(", ");
        noteParts.push(`🏘️ Imóveis recomendados: ${suggestionCodes}`);
      }

      const existingNotes = existingLeadData?.notes ?? "";
      const aiNotes = noteParts.join("\n");

      const cleanedNotes = existingNotes
        .replace(/\n?\n?🤖 Análise IA:[\s\S]*/g, "")
        .trim();

      updateFields.notes = cleanedNotes
        ? `${cleanedNotes}\n\n${aiNotes}`
        : aiNotes;

      if (Object.keys(updateFields).length > 0) {
        const { error: updateError } = await supabase
          .from("leads")
          .update(updateFields)
          .eq("id", lead_id);

        if (updateError) {
          console.error("[ai-lead-analyzer] lead update error:", updateError);
        }
      }

      // Audit event
      await supabase.from("audit_events").insert({
        user_id: null,
        lead_id,
        action: "AI_LEAD_ANALYZED",
        metadata: {
          analysis,
          suggestions_count: updateFields.ai_suggested_properties?.length ?? 0,
          message_preview: (message_text ?? "").substring(0, 200),
          had_image: !!image_url,
          had_audio: !!audio_url,
          transcription: analysis.transcription ?? null,
          image_description: analysis.image_description ?? null,
        },
      });

      // === AUTO-TRANSFER RENTAL LEADS ===
      const isRentalInterest =
        analysis.transaction_type === "aluguel" ||
        (analysis.property_code && suggestions.length > 0 &&
          suggestions.some(s => s.imoview_code === analysis.property_code && s.transaction_type === "Aluguel"));

      const normalizedCurrentMessage = (message_text ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      const hasExplicitSaleIntent = /\b(comprar|compra|venda|vender|a venda|financiar|financiamento)\b/i.test(normalizedCurrentMessage);

      if (isRentalInterest && !hasExplicitSaleIntent) {
        console.log(`[ai-lead-analyzer] Rental interest detected for lead ${lead_id}, triggering auto-transfer`);

        // Fetch lead data for WhatsApp notification
        const { data: leadData } = await supabase
          .from("leads")
          .select("name, phone, email, assigned_to")
          .eq("id", lead_id)
          .maybeSingle();

        if (leadData) {
          // === 1. ALWAYS discard the lead (regardless of WhatsApp) ===
          
          // Rollback quota if assigned
          if (leadData.assigned_to) {
            await supabase.rpc("rollback_quota_for_category", {
              _user_id: leadData.assigned_to,
              _lead_id: lead_id,
              _category: "locacao",
            });
          }

          // Mark lead as perdido
          await supabase.from("leads").update({
            status: "perdido",
            objection: "Interesse em locação",
            assigned_to: null,
            lead_category: "locacao",
            updated_at: new Date().toISOString(),
          }).eq("id", lead_id);

          // Cancel pending tasks
          await supabase.from("lead_tasks")
            .update({ status: "cancelled", updated_at: new Date().toISOString() })
            .eq("lead_id", lead_id).eq("status", "pending");

          // Deactivate assignments
          await supabase.from("lead_assignments")
            .update({ active: false })
            .eq("lead_id", lead_id).eq("active", true);

          console.log(`[ai-lead-analyzer] Lead ${lead_id} marked as rental/lost`);

          // === 2. TRY to send WhatsApp notification (non-blocking) ===
          let zapiResponse: any = null;
          try {
            const { data: rentalSettings } = await supabase
              .from("notification_settings")
              .select("value")
              .eq("key", "rental_notification")
              .maybeSingle();

            const config = (rentalSettings?.value as Record<string, string>) ?? {};
            const targetPhone = config.target_phone || Deno.env.get("DEFAULT_NOTIFY_PHONE") || "";
            const messageTemplate =
              config.message_template ||
              "Lead com interesse em locação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}";

            const whatsappMessage = messageTemplate
              .replace("{name}", leadData.name || "—")
              .replace("{phone}", leadData.phone || "—")
              .replace("{email}", leadData.email || "—");

            const { data: instance } = await supabase
              .from("whatsapp_instances")
              .select("zapi_instance_id, zapi_token, zapi_client_token")
              .eq("is_active", true)
              .limit(1)
              .maybeSingle();

            if (instance?.zapi_instance_id && instance?.zapi_token) {
              const zapiUrl = `https://api.z-api.io/instances/${instance.zapi_instance_id}/token/${instance.zapi_token}/send-text`;
              const zapiHeaders: Record<string, string> = { "Content-Type": "application/json" };
              if (instance.zapi_client_token) zapiHeaders["Client-Token"] = instance.zapi_client_token;

              const zapiRes = await fetch(zapiUrl, {
                method: "POST",
                headers: zapiHeaders,
                body: JSON.stringify({ phone: targetPhone, message: whatsappMessage }),
              });
              zapiResponse = await zapiRes.json();
              console.log(`[ai-lead-analyzer] Rental WhatsApp notification sent for lead ${lead_id}`);
            } else {
              console.warn("[ai-lead-analyzer] No active WhatsApp instance for rental notification (lead already discarded)");
            }
          } catch (whatsappErr) {
            console.warn("[ai-lead-analyzer] WhatsApp notification failed (lead already discarded):", whatsappErr);
          }

          // Audit
          await supabase.from("audit_events").insert({
            user_id: leadData.assigned_to,
            lead_id,
            action: "LEAD_AUTO_SENT_TO_RENTAL",
            metadata: {
              zapi_response: zapiResponse,
              detected_by: "ai-lead-analyzer",
              transaction_type: analysis.transaction_type,
              whatsapp_sent: zapiResponse !== null,
            },
          });
        }
      }
    }

    // ── OPTIMIZATION: Record analysis timestamp for debounce in zapi-webhook ──
    if (lead_id) {
      await supabase.from("audit_events").insert({
        user_id: null,
        lead_id,
        action: "AI_ANALYSIS_COMPLETED",
        metadata: {
          provider: aiProvider,
          model: resolvedModel,
          has_media: !!hasMediaContent,
        },
      }).catch(() => {}); // non-blocking
    }

    return new Response(JSON.stringify({ success: true, analysis }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[ai-lead-analyzer] fatal error:", message);
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
