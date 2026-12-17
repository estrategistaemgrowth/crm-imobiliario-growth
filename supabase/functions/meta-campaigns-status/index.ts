import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const META_GRAPH_URL = "https://graph.facebook.com/v21.0";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    const { data: settingsRow } = await supabase
      .from("notification_settings")
      .select("value")
      .eq("key", "meta_ads_settings")
      .single();

    if (!settingsRow) {
      return new Response(
        JSON.stringify({ error: "Meta Ads não configurado. Configure em Configurações → Integrações." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const settings = settingsRow.value as Record<string, unknown>;
    const secretToken = Deno.env.get("META_LEADGEN_PAGE_TOKEN");
    const fallbackToken = typeof settings.access_token === "string" ? settings.access_token : "";
    const accessToken = secretToken ?? fallbackToken;
    let adAccountId = settings.ad_account_id as string;

    if (!accessToken || !adAccountId) {
      return new Response(
        JSON.stringify({ error: "Token do Meta e Ad Account ID são obrigatórios." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!adAccountId.startsWith("act_")) {
      adAccountId = `act_${adAccountId}`;
    }

    // Fetch campaigns with live status (ACTIVE + PAUSED)
    const campaignsUrl = `${META_GRAPH_URL}/${adAccountId}/campaigns?` +
      new URLSearchParams({
        access_token: accessToken,
        fields: "id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,updated_time",
        effective_status: JSON.stringify(["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED"]),
        limit: "100",
      });

    const campRes = await fetch(campaignsUrl);
    const campData = await campRes.json();

    if (!campRes.ok) {
      console.error("[meta-campaigns-status] API error:", JSON.stringify(campData));
      return new Response(
        JSON.stringify({ error: "Erro ao buscar campanhas", details: campData.error ?? campData }),
        { status: campRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const campaigns: any[] = campData.data ?? [];
    const campaignIds = new Set(campaigns.map((c) => c.id));

    // Fetch ALL ads from the account in one call — more reliable than
    // campaign→adset→ads chain, which breaks on Advantage+ campaign types
    let allAccountAds: any[] = [];
    let adsNextUrl: string | null =
      `${META_GRAPH_URL}/${adAccountId}/ads?` +
      new URLSearchParams({
        access_token: accessToken,
        fields: "id,name,status,effective_status,campaign_id,adset_id,adset{name}",
        limit: "500",
      });

    while (adsNextUrl) {
      const adsRes = await fetch(adsNextUrl);
      const adsRaw = await adsRes.json();
      if (!adsRes.ok) {
        console.error("[meta-campaigns-status] ads fetch error:", JSON.stringify(adsRaw.error));
        break;
      }
      allAccountAds = allAccountAds.concat(adsRaw.data ?? []);
      adsNextUrl = adsRaw.paging?.next ?? null;
    }

    console.log(`[meta-campaigns-status] total ads in account: ${allAccountAds.length}`);

    // Group ads by campaign_id, keeping only ads from active/paused campaigns
    const adsByCampaign: Record<string, any[]> = {};
    allAccountAds.forEach((ad) => {
      if (!campaignIds.has(ad.campaign_id)) return;
      if (!adsByCampaign[ad.campaign_id]) adsByCampaign[ad.campaign_id] = [];
      adsByCampaign[ad.campaign_id].push(ad);
    });

    const enriched = campaigns.map((camp) => {
      const campAds = adsByCampaign[camp.id] ?? [];
      return {
        id: camp.id,
        name: camp.name,
        status: camp.status,
        effective_status: camp.effective_status,
        objective: camp.objective ?? null,
        daily_budget: camp.daily_budget ?? null,
        lifetime_budget: camp.lifetime_budget ?? null,
        start_time: camp.start_time ?? null,
        updated_time: camp.updated_time ?? null,
        ads: campAds.map((ad: any) => ({
          id: ad.id,
          name: ad.name,
          status: ad.status,
          effective_status: ad.effective_status,
          adset_name: ad.adset?.name ?? null,
        })),
      };
    });

    console.log("[meta-campaigns-status] Returning", enriched.length, "campaigns");

    return new Response(
      JSON.stringify({ success: true, campaigns: enriched }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[meta-campaigns-status] error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
