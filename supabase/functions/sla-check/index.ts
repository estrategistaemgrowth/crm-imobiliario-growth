import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const SLA_MINUTES = 10;
const MAX_ASSIGNMENTS = 6; // 1 original + 5 redistributions

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // ★ Business hours check (8h-20h BRT)
    const nowBRT = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const hour = nowBRT.getHours();
    const isBusinessHours = hour >= 8 && hour < 20;

    if (!isBusinessHours) {
      console.log(`[sla-check] Outside business hours (${hour}h BRT). Skipping SLA timeouts, running pool distribution only.`);

      // Still run pool distribution for new leads that arrived
      const { data: poolResult, error: poolErr } = await supabase.rpc("distribute_pool_leads");
      const poolData = poolResult as Record<string, unknown> | null;
      const poolDistributed = poolErr ? 0 : (poolData?.distributed as number ?? 0);
      const poolFailed = poolErr ? 0 : (poolData?.failed as number ?? 0);

      if (poolErr) console.error("Pool distribution error:", poolErr);

      return new Response(
        JSON.stringify({
          sla_count: 0,
          sla_results: [],
          pool_distributed: poolDistributed,
          pool_failed: poolFailed,
          skipped_reason: "outside_business_hours",
          brt_hour: hour,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const cutoff = new Date(Date.now() - SLA_MINUTES * 60 * 1000).toISOString();

    // ── Phase 1: SLA Timeout — find leads where the ASSIGNMENT is older than SLA ──
    const { data: expiredAssignments, error: fetchErr } = await supabase
      .from("lead_assignments")
      .select("lead_id, user_id, assigned_at, leads!inner(id, name, status, first_contact_at, assigned_to)")
      .eq("active", true)
      .lt("assigned_at", cutoff)
      .eq("leads.status", "novo")
      .is("leads.first_contact_at", null)
      .not("leads.assigned_to", "is", null)
      .limit(50);

    if (fetchErr) throw fetchErr;

    const results: Array<{ lead_id: string; lead_name: string; success: boolean; detail: string }> = [];

    if (expiredAssignments && expiredAssignments.length > 0) {
      const leadIds = [...new Set(expiredAssignments.map((a) => a.lead_id))];

      // Check which leads already have FIRST_MESSAGE_SENT done
      const { data: firstMsgDone } = await supabase
        .from("lead_tasks")
        .select("lead_id")
        .in("lead_id", leadIds)
        .eq("task_type", "FIRST_MESSAGE_SENT")
        .eq("status", "done");

      const firstMsgDoneSet = new Set((firstMsgDone ?? []).map((t: any) => t.lead_id));

      // ★ Identify rental leads to skip BEFORE generating SLA_TIMEOUT events (avoids notification spam)
      const { data: leadsFull } = await supabase
        .from("leads")
        .select("id, property_code, lead_category")
        .in("id", leadIds);

      const propertyCodes = (leadsFull ?? [])
        .map((l: any) => l.property_code)
        .filter((c: string | null) => c && c !== "");

      let rentalCodes = new Set<string>();
      if (propertyCodes.length > 0) {
        const { data: props } = await supabase
          .from("imoview_properties")
          .select("imoview_code, transaction_type")
          .in("imoview_code", propertyCodes)
          .eq("transaction_type", "Aluguel");
        rentalCodes = new Set((props ?? []).map((p: any) => p.imoview_code));
      }

      const rentalLeadIds = new Set(
        (leadsFull ?? [])
          .filter((l: any) => l.lead_category === "locacao" || (l.property_code && rentalCodes.has(l.property_code)))
          .map((l: any) => l.id)
      );

      // NOTE: We intentionally removed the "anyDoneSet" guard that checked for ANY completed task.
      // That guard caused leads to get stuck when agents completed follow-up tasks
      // without first completing FIRST_MESSAGE_SENT. The only valid gate is FIRST_MESSAGE_SENT.

      // A reactivation opens a new service cycle. Historical assignments stay
      // in the audit trail but must not consume the current cycle's SLA limit.
      const { data: cycleEvents } = await supabase
        .from("audit_events")
        .select("lead_id, created_at")
        .in("lead_id", leadIds)
        .in("action", ["LEAD_REACTIVATED_WHATSAPP", "INTAKE_REACTIVATED"])
        .order("created_at", { ascending: false });

      const cycleStartedAtMap = new Map<string, number>();
      (cycleEvents ?? []).forEach((event: any) => {
        if (!cycleStartedAtMap.has(event.lead_id)) {
          cycleStartedAtMap.set(event.lead_id, new Date(event.created_at).getTime());
        }
      });

      // ★ Check assignment counts for redistribution cap in the current cycle
      const { data: assignmentCounts } = await supabase
        .from("lead_assignments")
        .select("lead_id, assigned_at")
        .in("lead_id", leadIds);

      const assignmentCountMap = new Map<string, number>();
      (assignmentCounts ?? []).forEach((a: any) => {
        const cycleStartedAt = cycleStartedAtMap.get(a.lead_id) ?? Number.NEGATIVE_INFINITY;
        if (new Date(a.assigned_at).getTime() < cycleStartedAt) return;
        assignmentCountMap.set(a.lead_id, (assignmentCountMap.get(a.lead_id) ?? 0) + 1);
      });

      for (const assignment of expiredAssignments) {
        const lead = assignment.leads as any;

        // GUARD: Ignore stale assignment rows (owner already changed)
        if (!lead?.assigned_to || lead.assigned_to !== assignment.user_id) {
          console.log(
            `[sla-check] Skipping stale assignment for lead ${lead?.name ?? assignment.lead_id}: assignment.user_id=${assignment.user_id}, current_owner=${lead?.assigned_to}`,
          );
          continue;
        }

        // GUARD: Skip if first message was already sent
        if (firstMsgDoneSet.has(assignment.lead_id)) {
          console.log(`[sla-check] Lead ${lead.name} (${assignment.lead_id}) has FIRST_MESSAGE_SENT done — auto-fixing status and skipping SLA`);
          await supabase
            .from("leads")
            .update({ first_contact_at: new Date().toISOString(), status: "em_atendimento", updated_at: new Date().toISOString() })
            .eq("id", assignment.lead_id);
          results.push({
            lead_id: assignment.lead_id,
            lead_name: lead.name,
            success: false,
            detail: "Auto-fixed: FIRST_MESSAGE_SENT already done. Set em_atendimento.",
          });
          continue;
        }

        // ★ GUARD: Rental lead — mark as lost and skip (don't spam notifications)
        if (rentalLeadIds.has(assignment.lead_id)) {
          console.log(`[sla-check] Lead ${lead.name} (${assignment.lead_id}) is rental — marking as perdido.`);
          await supabase
            .from("leads")
            .update({ status: "perdido", lead_category: "locacao", updated_at: new Date().toISOString() })
            .eq("id", assignment.lead_id);
          await supabase.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("lead_id", assignment.lead_id).eq("status", "pending");
          results.push({
            lead_id: assignment.lead_id,
            lead_name: lead.name,
            success: false,
            detail: "Rental lead — marked as perdido (skipped SLA notification).",
          });
          continue;
        }

        // ★ GUARD: Max redistribution limit — mark as "perdido" automatically
        const totalAssignments = assignmentCountMap.get(assignment.lead_id) ?? 0;
        if (totalAssignments >= MAX_ASSIGNMENTS) {
          console.log(`[sla-check] Lead ${lead.name} (${assignment.lead_id}) hit max redistributions (${totalAssignments}). Marking as perdido.`);

          // Mark as perdido (no longer returns to pool — avoids stale leads)
          await supabase.from("leads").update({ status: "perdido", updated_at: new Date().toISOString() }).eq("id", assignment.lead_id);
          await supabase.from("lead_assignments").update({ active: false }).eq("lead_id", assignment.lead_id).eq("active", true);
          await supabase.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("lead_id", assignment.lead_id).eq("status", "pending");

          await supabase.from("audit_events").insert({
            user_id: assignment.user_id,
            lead_id: assignment.lead_id,
            action: "SLA_MAX_REDISTRIBUTIONS",
            metadata: {
              assignment_count: totalAssignments,
              lead_name: lead.name,
              message: `Lead atingiu limite de ${MAX_ASSIGNMENTS} atribuições sem contato. Marcado como perdido automaticamente.`,
            },
          });

          results.push({
            lead_id: assignment.lead_id,
            lead_name: lead.name,
            success: false,
            detail: `Max redistributions reached (${totalAssignments}). Marked as perdido.`,
          });
          continue;
        }

        // Log SLA_TIMEOUT audit event
        await supabase.from("audit_events").insert({
          user_id: assignment.user_id,
          lead_id: assignment.lead_id,
          action: "SLA_TIMEOUT",
          metadata: {
            reason: `cron: ${SLA_MINUTES}min sem contato`,
            lead_name: lead.name,
            assigned_at: assignment.assigned_at,
          },
        });

        // Call auto_distribute_lead to reassign
        const { data, error } = await supabase.rpc("auto_distribute_lead", {
          p_lead_id: assignment.lead_id,
        });

        const result = data as Record<string, unknown> | null;

        if (error) {
          results.push({ lead_id: assignment.lead_id, lead_name: lead.name, success: false, detail: error.message });
        } else if (result?.success) {
          results.push({ lead_id: assignment.lead_id, lead_name: lead.name, success: true, detail: `Redistributed to ${result.assigned_to}` });

          // Sync new agent to Imoview (non-blocking)
          if (result.assigned_to) {
            try {
              await fetch(`${supabaseUrl}/functions/v1/imoview-sync-lead-update`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${serviceRoleKey}`,
                  apikey: serviceRoleKey,
                },
                body: JSON.stringify({
                  action: "update_agent",
                  lead_id: assignment.lead_id,
                  new_agent_id: result.assigned_to,
                }),
              }).catch((e) => console.warn("[sla-check] Imoview agent sync error:", e));
            } catch { /* non-blocking */ }
          }

          // ★ Notify the PREVIOUS agent that this lead was taken away for lack of response.
          // Without this, the agent only ever sees the "new lead" ping and the lead
          // silently vanishes from their list once the SLA reassigns it — looks like a bug.
          if (result.assigned_to !== assignment.user_id) {
            const leadFirstName = lead.name?.trim().split(/\s+/)[0] ?? "Lead";

            fetch(`${supabaseUrl}/functions/v1/send-push`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${serviceRoleKey}`,
              },
              body: JSON.stringify({
                user_id: assignment.user_id,
                title: `⏰ Lead ${leadFirstName} foi redistribuído`,
                body: `Sem contato em ${SLA_MINUTES} minutos — o lead passou para outro corretor.`,
                url: "/",
                tag: `lead-sla-lost-${assignment.lead_id}`,
              }),
            }).catch((e) => console.warn("[sla-check] send-push (lost lead) error:", e));

            fetch(`${supabaseUrl}/functions/v1/notify-agent-whatsapp`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${serviceRoleKey}`,
              },
              body: JSON.stringify({
                user_id: assignment.user_id,
                lead_name: leadFirstName,
                lead_source: "sla-lost",
                custom_message: `⏰ *${leadFirstName}* foi redistribuído para outro corretor.\nVocê não registrou a 1ª mensagem em ${SLA_MINUTES} minutos.`,
              }),
            }).catch((e) => console.warn("[sla-check] notify-agent-whatsapp (lost lead) error:", e));
          }
        } else {
          results.push({ lead_id: assignment.lead_id, lead_name: lead.name, success: false, detail: (result?.message as string) ?? "Returned to pool" });
        }
      }
    }

    // ── Phase 2: Pool redistribution — distribute orphan leads ──
    const { data: poolResult, error: poolErr } = await supabase.rpc("distribute_pool_leads");
    
    const poolData = poolResult as Record<string, unknown> | null;
    const poolDistributed = poolErr ? 0 : (poolData?.distributed as number ?? 0);
    const poolFailed = poolErr ? 0 : (poolData?.failed as number ?? 0);

    if (poolErr) {
      console.error("Pool distribution error:", poolErr);
    }

    console.log(`SLA check: ${results.length} expired leads processed, pool: ${poolDistributed} distributed / ${poolFailed} failed`, results);

    return new Response(
      JSON.stringify({ 
        sla_count: results.length, 
        sla_results: results,
        pool_distributed: poolDistributed,
        pool_failed: poolFailed,
        brt_hour: hour,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("SLA check error:", err);
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
