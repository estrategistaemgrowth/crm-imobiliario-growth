import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Default: snapshot previous month
    const now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth(); // 0-indexed, so this is previous month
    if (month === 0) { year--; month = 12; }

    // Allow override via body
    try {
      const body = await req.json();
      if (body?.year) year = body.year;
      if (body?.month) month = body.month;
    } catch {}

    const monthStart = new Date(year, month - 1, 1).toISOString();
    const monthEnd = new Date(year, month, 0, 23, 59, 59).toISOString();

    // Check if snapshot already exists
    const { data: existing } = await supabase
      .from("ranking_snapshots")
      .select("id")
      .eq("period_year", year)
      .eq("period_month", month)
      .limit(1);

    if (existing && existing.length > 0) {
      return new Response(JSON.stringify({ message: "Snapshot already exists", year, month }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get corretores
    const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "corretor");
    const corretorIds = (roles ?? []).map((r: any) => r.user_id);
    if (corretorIds.length === 0) {
      return new Response(JSON.stringify({ message: "No corretores found" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get score events for the month
    const { data: events } = await supabase
      .from("score_events")
      .select("user_id, points")
      .gte("created_at", monthStart)
      .lte("created_at", monthEnd);

    const pointsMap: Record<string, number> = {};
    (events ?? []).forEach((e: any) => {
      pointsMap[e.user_id] = (pointsMap[e.user_id] ?? 0) + (e.points ?? 0);
    });

    // Get tasks done in the month
    const { data: tasks } = await supabase
      .from("lead_tasks")
      .select("user_id, task_type")
      .eq("status", "done")
      .gte("completed_at", monthStart)
      .lte("completed_at", monthEnd);

    const tasksByUser: Record<string, any> = {};
    (tasks ?? []).forEach((t: any) => {
      if (!tasksByUser[t.user_id]) tasksByUser[t.user_id] = { total: 0, visits: 0, followups: 0, objections: 0, first_messages: 0, proposals: 0 };
      tasksByUser[t.user_id].total++;
      if (t.task_type === "VISIT_SCHEDULED") tasksByUser[t.user_id].visits++;
      if (t.task_type === "FOLLOWUP_DONE") tasksByUser[t.user_id].followups++;
      if (t.task_type === "OBJECTION_LOGGED") tasksByUser[t.user_id].objections++;
      if (t.task_type === "FIRST_MESSAGE_SENT") tasksByUser[t.user_id].first_messages++;
      if (t.task_type === "PROPOSAL_SENT") tasksByUser[t.user_id].proposals++;
    });

    // Get wins
    const { data: wins } = await supabase
      .from("leads")
      .select("assigned_to")
      .eq("status", "won")
      .gte("updated_at", monthStart)
      .lte("updated_at", monthEnd);

    const winsMap: Record<string, number> = {};
    (wins ?? []).forEach((l: any) => {
      if (l.assigned_to) winsMap[l.assigned_to] = (winsMap[l.assigned_to] ?? 0) + 1;
    });

    // Get levels
    const { data: scores } = await supabase.from("agent_scores").select("user_id, level");
    const levelMap: Record<string, number> = {};
    (scores ?? []).forEach((s: any) => { levelMap[s.user_id] = s.level; });

    // Build ranking sorted by points
    const ranked = corretorIds
      .map((uid: string) => ({
        user_id: uid,
        total_points: pointsMap[uid] ?? 0,
        tasks_done: tasksByUser[uid]?.total ?? 0,
        visits: tasksByUser[uid]?.visits ?? 0,
        followups: tasksByUser[uid]?.followups ?? 0,
        objections: tasksByUser[uid]?.objections ?? 0,
        first_messages: tasksByUser[uid]?.first_messages ?? 0,
        proposals: tasksByUser[uid]?.proposals ?? 0,
        wins: winsMap[uid] ?? 0,
        level: levelMap[uid] ?? 1,
      }))
      .sort((a: any, b: any) => b.total_points - a.total_points);

    // Insert snapshots
    const rows = ranked.map((r: any, idx: number) => ({
      user_id: r.user_id,
      period_year: year,
      period_month: month,
      total_points: r.total_points,
      tasks_done: r.tasks_done,
      visits: r.visits,
      followups: r.followups,
      objections: r.objections,
      first_messages: r.first_messages,
      proposals: r.proposals,
      wins: r.wins,
      level: r.level,
      rank_position: idx + 1,
    }));

    const { error } = await supabase.from("ranking_snapshots").upsert(rows, {
      onConflict: "user_id,period_year,period_month",
    });

    if (error) throw error;

    return new Response(JSON.stringify({ success: true, year, month, count: rows.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
