import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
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

    // Load Meta Ads settings from DB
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
    const body = req.method === "POST"
      ? await req.json().catch(() => ({} as Record<string, unknown>))
      : {} as Record<string, unknown>;
    const isTestConnection = body.test_connection === true;

    if (!accessToken || !adAccountId) {
      return new Response(
        JSON.stringify({ error: "Token do Meta e Ad Account ID são obrigatórios." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Ensure act_ prefix
    if (!adAccountId.startsWith("act_")) {
      adAccountId = `act_${adAccountId}`;
    }

    if (isTestConnection) {
      const accountUrl = `${META_GRAPH_URL}/${adAccountId}?` + new URLSearchParams({
        fields: "name,account_status",
        access_token: accessToken,
      });

      const accountRes = await fetch(accountUrl);
      const accountData = await accountRes.json();

      if (!accountRes.ok) {
        console.error("[meta-sync] Meta API test error:", JSON.stringify(accountData));
        return new Response(
          JSON.stringify({ error: "Erro na API do Meta", details: accountData.error ?? accountData }),
          { status: accountRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          name: accountData.name,
          account_status: accountData.account_status,
          token_source: secretToken ? "secret" : "database",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Determine date range (last 30 days by default)
    const now = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(now.getDate() - 30);

    const dateStart = typeof body.date_start === "string" ? body.date_start : thirtyDaysAgo.toISOString().slice(0, 10);
    const dateStop = typeof body.date_stop === "string" ? body.date_stop : now.toISOString().slice(0, 10);

    // Fetch campaign-level insights with DAILY granularity (time_increment=1)
    // This ensures each row represents a single day per ad, preventing overlapping date ranges
    const insightsUrl = `${META_GRAPH_URL}/${adAccountId}/insights?` +
      new URLSearchParams({
        access_token: accessToken,
        fields: "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks,actions",
        level: "ad",
        time_range: JSON.stringify({ since: dateStart, until: dateStop }),
        time_increment: "1",
        limit: "500",
      });

    console.log("[meta-sync] Fetching insights for", adAccountId, "from", dateStart, "to", dateStop, "(daily granularity)");

    let allRows: any[] = [];
    let nextUrl: string | null = insightsUrl;

    // Paginate through all results
    while (nextUrl) {
      const metaRes = await fetch(nextUrl);
      const metaData = await metaRes.json();

      if (!metaRes.ok) {
        console.error("[meta-sync] Meta API error:", JSON.stringify(metaData));
        return new Response(
          JSON.stringify({ error: "Erro na API do Meta", details: metaData.error ?? metaData }),
          { status: metaRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      allRows = allRows.concat(metaData.data ?? []);
      nextUrl = metaData.paging?.next ?? null;
    }

    const rows = allRows;
    console.log("[meta-sync] Got", rows.length, "daily insight rows");

    let upserted = 0;
    let errors = 0;

    // Build all records first
    const records = rows.map((row: any) => {
      const leadAction = (row.actions ?? []).find(
        (a: any) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped",
      );
      const leadsCount = leadAction ? Number(leadAction.value) : 0;

      const msgAction = (row.actions ?? []).find(
        (a: any) =>
          a.action_type === "onsite_conversion.messaging_conversation_started_7d" ||
          a.action_type === "messaging_conversation_started_7d" ||
          a.action_type === "onsite_conversion.messaging_first_reply",
      );
      const messagingConversations = msgAction ? Number(msgAction.value) : 0;

      const spend = Number(row.spend ?? 0);
      const costPerLead = leadsCount > 0 ? spend / leadsCount : null;

      return {
        campaign_id: row.campaign_id ?? null,
        campaign_name: row.campaign_name ?? null,
        adset_id: row.adset_id ?? null,
        adset_name: row.adset_name ?? null,
        ad_id: row.ad_id ?? null,
        ad_name: row.ad_name ?? null,
        spend,
        impressions: Number(row.impressions ?? 0),
        clicks: Number(row.clicks ?? 0),
        leads_count: leadsCount,
        cost_per_lead: costPerLead,
        messaging_conversations: messagingConversations,
        date_start: row.date_start ?? dateStart,
        date_stop: row.date_stop ?? dateStop,
        raw_insights: row,
        synced_at: new Date().toISOString(),
      };
    });

    // Batch upsert in chunks of 500 (parallelized) to stay well under 150s timeout
    const CHUNK = 500;
    const chunks: any[][] = [];
    for (let i = 0; i < records.length; i += CHUNK) {
      chunks.push(records.slice(i, i + CHUNK));
    }

    const results = await Promise.all(
      chunks.map((chunk) =>
        supabase.from("meta_campaigns").upsert(chunk, { onConflict: "ad_id,date_start,date_stop" }),
      ),
    );

    for (let i = 0; i < results.length; i++) {
      const { error: upsertErr } = results[i];
      if (upsertErr) {
        console.error("[meta-sync] batch upsert error:", upsertErr.message);
        errors += chunks[i].length;
      } else {
        upserted += chunks[i].length;
      }
    }


    // Log sync
    await supabase.from("integration_sync_logs").insert({
      integration: "meta_ads",
      status: errors > 0 ? "partial" : "success",
      items_processed: rows.length,
      items_created: upserted,
      items_errored: errors,
      finished_at: new Date().toISOString(),
    });

    console.log("[meta-sync] Done. Upserted:", upserted, "Errors:", errors);

    return new Response(
      JSON.stringify({ success: true, synced: upserted, errors, total: rows.length }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[meta-sync] error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
