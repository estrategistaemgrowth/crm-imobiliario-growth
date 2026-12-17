import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } }
  );

  // Verify caller is admin
  const authHeader = req.headers.get("Authorization");
  if (authHeader) {
    const token = authHeader.replace("Bearer ", "");
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Admin only" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  try {
    // 1. Fetch all active campaign tag rules
    const { data: rules } = await supabase
      .from("whatsapp_campaign_tags")
      .select("id, label, match_keywords, match_mode, campaign_name, ad_name, ad_platform")
      .eq("is_active", true)
      .order("priority", { ascending: true });

    if (!rules || rules.length === 0) {
      return new Response(JSON.stringify({ success: true, updated: 0, message: "Nenhuma regra ativa" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Build a set of labels that should be remapped to campaign_name
    const labelToMetaName: Record<string, string> = {};
    rules.forEach((r: any) => {
      if (r.campaign_name && r.label && r.campaign_name !== r.label) {
        labelToMetaName[r.label] = r.campaign_name;
      }
    });
    const remappableLabels = Object.keys(labelToMetaName);

    // 3. Fetch leads: either no campaign, or campaign matches an old label that needs updating
    const { data: leadsNoCampaign } = await supabase
      .from("leads")
      .select("id, first_message, source, source_channel, campaign")
      .eq("source", "whatsapp")
      .is("campaign", null)
      .not("first_message", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000);

    // Also fetch leads with stale label values that should be updated to meta campaign names
    let leadsWithOldLabels: any[] = [];
    if (remappableLabels.length > 0) {
      const { data } = await supabase
        .from("leads")
        .select("id, first_message, source, source_channel, campaign")
        .in("campaign", remappableLabels)
        .order("created_at", { ascending: false })
        .limit(1000);
      leadsWithOldLabels = data ?? [];
    }

    const leads = [...(leadsNoCampaign ?? []), ...leadsWithOldLabels];

    if (leads.length === 0) {
      return new Response(JSON.stringify({ success: true, updated: 0, message: "Nenhum lead para processar" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let updated = 0;
    const results: Array<{ lead_id: string; campaign: string }> = [];

    for (const lead of leads) {
      let matchedRule: typeof rules[0] | null = null;

      // If lead already has a campaign that's a known label, remap directly to Meta name
      if (lead.campaign && labelToMetaName[lead.campaign]) {
        matchedRule = {
          id: "label-remap",
          label: lead.campaign,
          campaign_name: labelToMetaName[lead.campaign],
          ad_name: null,
          ad_platform: "meta",
          match_keywords: [],
          match_mode: "exact",
        } as any;
      }

      // If no remap, try keyword matching on first_message
      if (!matchedRule && lead.first_message) {
        const msgLower = (lead.first_message ?? "").toLowerCase();
        const msgNormalized = msgLower
          .replace(/[.,;:!?\-–—()[\]{}"'`\n\r\t]/g, " ")
          .replace(/\s+/g, " ")
          .trim();

        for (const rule of rules) {
          const keywords: string[] = rule.match_keywords ?? [];
          if (keywords.length === 0) continue;

          if (rule.match_mode === "exact") {
            if (keywords.some((kw: string) => {
              const kwNormalized = kw.toLowerCase()
                .replace(/[.,;:!?\-–—()[\]{}"'`\n\r\t]/g, " ")
                .replace(/\s+/g, " ")
                .trim();
              return msgNormalized === kwNormalized || msgNormalized.includes(kwNormalized);
            })) {
              matchedRule = rule;
              break;
            }
          } else {
            if (keywords.some((kw: string) => msgLower.includes(kw.toLowerCase()))) {
              matchedRule = rule;
              break;
            }
          }
        }

        // Fallback: auto-detect property code
        if (!matchedRule) {
          const propertyCodeMatch = msgLower.match(/im[oó]vel[:\s]*(\d{4,6})/i);
          if (propertyCodeMatch) {
            const code = propertyCodeMatch[1];
            matchedRule = {
              id: "auto-detected",
              label: `CÓDIGO ${code}`,
              campaign_name: `CÓDIGO ${code}`,
              ad_name: null,
              ad_platform: "meta",
              match_keywords: [],
              match_mode: "exact",
            } as any;
          }
        }
      }

      if (matchedRule) {
        const campaignName = matchedRule.campaign_name || matchedRule.label;
        // Skip if campaign is already correct
        if (lead.campaign === campaignName) continue;

        const updateFields: any = {
          campaign: campaignName,
          updated_at: new Date().toISOString(),
        };
        if (matchedRule.ad_name) updateFields.ad_set = matchedRule.ad_name;
        if (matchedRule.ad_platform === "google") {
          updateFields.source_channel = "google_ads";
        }

        const { error } = await supabase.from("leads").update(updateFields).eq("id", lead.id);
        if (!error) {
          updated++;
          results.push({ lead_id: lead.id, campaign: campaignName });
        }
      }
    }

    // Audit
    if (updated > 0) {
      await supabase.from("audit_events").insert({
        user_id: null,
        action: "CAMPAIGN_BACKFILL",
        metadata: {
          total_leads_checked: leads.length,
          total_updated: updated,
          rules_count: rules.length,
          sample: results.slice(0, 10),
        },
      });
    }

    return new Response(
      JSON.stringify({ success: true, checked: leads.length, updated, results: results.slice(0, 20) }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    console.error("[backfill-campaign-tags] Error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
