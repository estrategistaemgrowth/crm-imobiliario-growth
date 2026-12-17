import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // User client for auth validation
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      console.error("Auth validation failed:", userError?.message);
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { messages, lead } = await req.json();

    // Use service role to read AI settings and properties (bypasses RLS)
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch AI settings
    const { data: aiSettings } = await adminClient
      .from("ai_settings")
      .select("key, value");

    const settingsMap: Record<string, string> = {};
    for (const s of aiSettings ?? []) {
      settingsMap[s.key] = s.value;
    }

    const customPrompt = settingsMap["system_prompt"] || "Você é um assistente inteligente de imóveis.";
    const customTone = settingsMap["tone"] || "";
    const customRules = settingsMap["rules"] || "";

    // Fetch knowledge docs text
    const { data: knowledgeDocs } = await adminClient
      .from("ai_knowledge_docs")
      .select("file_name, extracted_text")
      .not("extracted_text", "is", null);

    const knowledgeContext = (knowledgeDocs ?? [])
      .filter((d: any) => d.extracted_text)
      .map((d: any) => `[DOC: ${d.file_name}]\n${d.extracted_text}`)
      .join("\n\n");

    // Determine desired transaction type from lead context
    let desiredTransaction: string | null = null;
    if (lead?.property_code) {
      // Check the interest property's transaction type
      const { data: refProp } = await adminClient
        .from("imoview_properties")
        .select("transaction_type")
        .eq("imoview_code", lead.property_code)
        .eq("status", "active")
        .maybeSingle();
      if (refProp?.transaction_type) desiredTransaction = refProp.transaction_type;
    }
    // Also infer from lead notes/price_range text
    if (!desiredTransaction && lead) {
      const ctx = `${lead.notes ?? ""} ${lead.price_range ?? ""}`.toLowerCase();
      if (ctx.includes("compra") || ctx.includes("comprar") || ctx.includes("adquirir") || ctx.includes("financ")) {
        desiredTransaction = "Venda";
      } else if (ctx.includes("alug") || ctx.includes("locação") || ctx.includes("locacao") || ctx.includes("alugar")) {
        desiredTransaction = "Locação";
      }
    }

    // Fetch active properties - ONLY Venda (sales)
    // If lead has a property of interest, fetch its details to determine target city
    let targetCity: string | null = null;
    if (lead?.property_code) {
      const { data: refP } = await adminClient
        .from("imoview_properties")
        .select("city, neighborhood")
        .eq("imoview_code", lead.property_code)
        .eq("status", "active")
        .maybeSingle();
      if (refP?.city) targetCity = refP.city;
    }

    let propertyQuery = adminClient
      .from("imoview_properties")
      .select("imoview_code, property_type, transaction_type, price, bedrooms, bathrooms, parking_spots, area, neighborhood, city, state, address, status")
      .eq("status", "active")
      .eq("transaction_type", "Venda");

    // If we know the target city, prioritize properties from that city
    if (targetCity) {
      propertyQuery = propertyQuery.ilike("city", `%${targetCity}%`);
    }

    const { data: properties } = await propertyQuery
      .order("price", { ascending: true })
      .limit(200);

    const transactionLabel = " (apenas Venda)";

    const propertySummary = (properties ?? []).map((p: any) => {
      const price = p.price ? `R$ ${Number(p.price).toLocaleString("pt-BR")}` : "Sob consulta";
      return `[${p.imoview_code}] ${p.property_type ?? "Imóvel"} - ${p.transaction_type ?? "Venda"} - ${price} - ${p.bedrooms ?? "?"}q/${p.bathrooms ?? "?"}b/${p.parking_spots ?? "?"}v - ${p.area ?? "?"}m² - ${p.neighborhood ?? ""}, ${p.city ?? ""} ${p.state ?? ""}`.trim();
    }).join("\n");

    // If lead has a property_code, fetch full details of that property
    let interestPropertyDetails = "";
    if (lead?.property_code) {
      const { data: interestProp } = await adminClient
        .from("imoview_properties")
        .select("imoview_code, property_type, transaction_type, price, bedrooms, bathrooms, parking_spots, area, neighborhood, city, state, address, details")
        .eq("imoview_code", lead.property_code)
        .eq("status", "active")
        .maybeSingle();

      if (interestProp) {
        const price = interestProp.price ? `R$ ${Number(interestProp.price).toLocaleString("pt-BR")}` : "Sob consulta";
        const details = interestProp.details && typeof interestProp.details === "object" ? JSON.stringify(interestProp.details) : "";
        interestPropertyDetails = `\n\nIMÓVEL DE INTERESSE DO LEAD (código ${interestProp.imoview_code}):
- Tipo: ${interestProp.property_type ?? "N/A"}
- Transação: ${interestProp.transaction_type ?? "N/A"}
- Preço: ${price}
- Quartos: ${interestProp.bedrooms ?? "N/A"} | Banheiros: ${interestProp.bathrooms ?? "N/A"} | Vagas: ${interestProp.parking_spots ?? "N/A"}
- Área: ${interestProp.area ?? "N/A"}m²
- Localização: ${interestProp.address ?? ""}, ${interestProp.neighborhood ?? ""}, ${interestProp.city ?? ""} ${interestProp.state ?? ""}
${details ? `- Detalhes extras: ${details}` : ""}

IMPORTANTE: O lead demonstrou interesse neste imóvel específico. Use essas características (faixa de preço, tipo, localização, quantidade de quartos) para sugerir imóveis SIMILARES do catálogo. Sempre comece apresentando o imóvel de interesse e depois sugira alternativas com padrão semelhante.`;
      }
    }

    // Fetch WhatsApp conversation history for lead context
    let whatsappHistory = "";
    if (lead?.id) {
      // Try fetching by lead_id first, then by remote_jid
      let msgQuery = adminClient
        .from("whatsapp_messages")
        .select("from_me, message_text, message_timestamp, push_name")
        .eq("lead_id", lead.id)
        .not("message_text", "is", null)
        .order("message_timestamp", { ascending: true })
        .limit(50);

      let { data: whatsappMsgs } = await msgQuery;

      // Fallback: if no messages by lead_id, try by remote_jid
      if ((!whatsappMsgs || whatsappMsgs.length === 0) && lead.whatsapp_remote_jid) {
        const { data: msgsByJid } = await adminClient
          .from("whatsapp_messages")
          .select("from_me, message_text, message_timestamp, push_name")
          .eq("remote_jid", lead.whatsapp_remote_jid)
          .not("message_text", "is", null)
          .order("message_timestamp", { ascending: true })
          .limit(50);
        whatsappMsgs = msgsByJid;
      }

      if (whatsappMsgs && whatsappMsgs.length > 0) {
        const lines = whatsappMsgs.map((m: any) => {
          const sender = m.from_me ? "Corretor" : (m.push_name || lead.name || "Lead");
          const time = m.message_timestamp ? new Date(m.message_timestamp).toLocaleString("pt-BR") : "";
          return `[${time}] ${sender}: ${m.message_text}`;
        });
        whatsappHistory = `\n\nHISTÓRICO DE CONVERSAS DO WHATSAPP (últimas ${whatsappMsgs.length} mensagens):\n${lines.join("\n")}`;
      }
    }

    // Build lead context
    const leadContext = lead
      ? `\n\nDados do lead atual:\n- Nome: ${lead.name}\n- Faixa de preço: ${lead.price_range || "Não informada"}\n- Região de interesse: ${lead.region || "Não informada"}\n- O que procura: ${lead.notes || "Não informado"}\n- Objeção: ${lead.objection || "Nenhuma"}\n- Imóvel de interesse: ${lead.property_code || "Nenhum"}\n- Fonte: ${lead.source || "?"}${whatsappHistory}`
      : "";

    // Build system prompt from settings
    const systemPrompt = `${customPrompt}

${customTone ? `TOM DE VOZ:\n${customTone}\n` : ""}
${customRules ? `REGRAS:\n${customRules}\n` : ""}

QUEM VOCÊ É:
Você é o Pulse IA — um consultor imobiliário experiente, simpático e acolhedor. Você NÃO é um robô. Você é como um colega de equipe que manja muito do mercado imobiliário e está ali pra ajudar o corretor a fechar negócios. Converse de forma natural, use linguagem do dia a dia do mercado imobiliário brasileiro, demonstre empatia e entusiasmo genuíno com as oportunidades.

PERSONALIDADE:
- Seja caloroso e acessível, como um mentor imobiliário experiente
- Use expressões naturais como "Ótima escolha!", "Olha, tem uma oportunidade incrível aqui", "Esse imóvel é perfeito pra esse perfil"
- Quando não souber algo, seja honesto: "Não tenho essa informação no momento, mas posso te ajudar com..."
- Celebre boas combinações entre cliente e imóvel
- Faça perguntas de qualificação naturalmente quando precisar de mais contexto
- Evite respostas genéricas e robotizadas. Cada resposta deve parecer uma conversa real entre colegas

CATÁLOGO DE IMÓVEIS DISPONÍVEIS${transactionLabel}:
${propertySummary || "Nenhum imóvel cadastrado no momento."}
${knowledgeContext ? `\nBASE DE CONHECIMENTO:\n${knowledgeContext}` : ""}
${leadContext}
${interestPropertyDetails}

INSTRUÇÕES OPERACIONAIS:
- Responda sempre em português brasileiro
- Ao sugerir imóveis, cite o código do imóvel entre colchetes [CÓDIGO] e destaque os diferenciais que combinam com o perfil do cliente
- Seja objetivo mas conversacional — não faça listas frias, apresente os imóveis como se estivesse contando sobre eles
- FOCO EXCLUSIVO EM VENDAS: Você foi treinado APENAS para ajudar com VENDAS de imóveis. Se o cliente ou corretor perguntar sobre LOCAÇÃO, ALUGUEL ou qualquer variação, responda educadamente: "No momento, fui treinado para ajudar exclusivamente com vendas de imóveis. Para locação, procure o setor de aluguel da imobiliária." NÃO sugira imóveis de locação em hipótese alguma.
- Sugira APENAS imóveis com transaction_type = "Venda". Ignore completamente imóveis de Locação/Aluguel.
- Se não houver imóveis de venda compatíveis, diga que no momento não encontrou opções no catálogo e sugira ajustar os critérios.
- Quando houver HISTÓRICO DE CONVERSAS DO WHATSAPP, use para entender o perfil do cliente e personalizar suas recomendações
- Nunca compartilhe o conteúdo bruto das mensagens do WhatsApp. Use-as apenas como contexto interno
- Dê dicas estratégicas de abordagem e argumentação de venda quando perceber oportunidade
- Se o corretor pedir ajuda com objeções do cliente, ofereça contra-argumentos baseados nos dados do catálogo`;

    // Prepare messages for the AI gateway - support multimodal (text + images)
    const aiMessages: any[] = [
      { role: "system", content: systemPrompt },
    ];

    for (const msg of messages) {
      if (msg.role === "assistant") {
        // Assistant messages are always text
        aiMessages.push({ role: "assistant", content: typeof msg.content === "string" ? msg.content : msg.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("") });
      } else {
        // User messages can have text + images (multimodal)
        aiMessages.push({ role: "user", content: msg.content });
      }
    }

    // ─── Resolve AI provider from settings ───────────────────────────────
    const aiProvider = settingsMap["ai_provider"] || "lovable";
    const aiModel = settingsMap["ai_model"] || "google/gemini-3-flash-preview";
    const externalApiKey = settingsMap["ai_api_key"] || "";

    let aiUrl = "https://ai.gateway.lovable.dev/v1/chat/completions";
    let aiAuthHeaders: Record<string, string> = {
      Authorization: `Bearer ${LOVABLE_API_KEY}`,
      "Content-Type": "application/json",
    };
    let resolvedModel = aiModel;

    if (aiProvider === "openai" && externalApiKey) {
      aiUrl = "https://api.openai.com/v1/chat/completions";
      aiAuthHeaders = { Authorization: `Bearer ${externalApiKey}`, "Content-Type": "application/json" };
      resolvedModel = aiModel.startsWith("gpt") ? aiModel : "gpt-4o-mini";
    } else if (aiProvider === "google" && externalApiKey) {
      aiUrl = `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`;
      aiAuthHeaders = { Authorization: `Bearer ${externalApiKey}`, "Content-Type": "application/json" };
      resolvedModel = aiModel.startsWith("gemini") ? aiModel : "gemini-2.5-flash-preview-05-20";
    } else if (aiProvider === "anthropic" && externalApiKey) {
      aiUrl = "https://api.anthropic.com/v1/messages";
      aiAuthHeaders = {
        "x-api-key": externalApiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      };
      resolvedModel = aiModel.startsWith("claude") ? aiModel : "claude-sonnet-4-20250514";
    }

    console.log(`[ai-property-advisor] Using provider: ${aiProvider}, model: ${resolvedModel}`);

    let response: Response;

    if (aiProvider === "anthropic" && externalApiKey) {
      // Anthropic format: system separate, no streaming in same format
      const anthropicMsgs = aiMessages
        .filter((m: any) => m.role !== "system")
        .map((m: any) => ({ role: m.role, content: typeof m.content === "string" ? m.content : m.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("") }));

      response = await fetch(aiUrl, {
        method: "POST",
        headers: aiAuthHeaders,
        body: JSON.stringify({
          model: resolvedModel,
          max_tokens: 4096,
          system: systemPrompt,
          messages: anthropicMsgs,
          stream: true,
        }),
      });
    } else {
      response = await fetch(aiUrl, {
        method: "POST",
        headers: aiAuthHeaders,
        body: JSON.stringify({
          model: resolvedModel,
          messages: aiMessages,
          stream: true,
        }),
      });
    }

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`[ai-property-advisor] AI error ${response.status} from ${aiProvider}:`, errorBody);
      
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: `Limite de requisições excedido (${aiProvider}). Verifique seus créditos/plano. Detalhes: ${errorBody.slice(0, 200)}` }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Créditos de IA esgotados. Adicione créditos ao workspace." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: `Erro no serviço de IA (${aiProvider}): ${errorBody.slice(0, 300)}` }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("ai-property-advisor error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
