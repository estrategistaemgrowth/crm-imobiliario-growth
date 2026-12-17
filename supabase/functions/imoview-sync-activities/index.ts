import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const JSON_HEADERS = { ...corsHeaders, "Content-Type": "application/json" };
const IMOVIEW_BASE = "https://api.imoview.com.br";

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

// Map task_type to Imoview codigoTipo
function mapTaskToTipo(taskType: string): number {
  const map: Record<string, number> = {
    FIRST_MESSAGE_SENT: 2,   // Contato
    FOLLOWUP_SCHEDULED: 2,   // Follow-up
    VISIT_SCHEDULED: 4,      // Visita
    OBJECTION_LOGGED: 1,     // Observação
    FOLLOWUP_DONE: 2,        // Follow-up
    PROPOSAL_SENT: 3,        // Proposta
  };
  return map[taskType] ?? 1;
}

function mapTaskToTitle(taskType: string, leadName: string): string {
  const map: Record<string, string> = {
    FIRST_MESSAGE_SENT: `Primeiro contato - ${leadName}`,
    FOLLOWUP_SCHEDULED: `Follow-up agendado - ${leadName}`,
    VISIT_SCHEDULED: `Visita agendada - ${leadName}`,
    OBJECTION_LOGGED: `Objeção registrada - ${leadName}`,
    FOLLOWUP_DONE: `Follow-up realizado - ${leadName}`,
    PROPOSAL_SENT: `Proposta enviada - ${leadName}`,
  };
  return map[taskType] ?? `Tarefa - ${leadName}`;
}

function isServiceRoleCall(req: Request): boolean {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return false;
  const token = authHeader.replace("Bearer ", "");
  return token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
}

function getServiceRoleAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

async function authenticateUser(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;

  const token = authHeader.replace("Bearer ", "");
  const anonClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
  );
  const { data: { user }, error } = await anonClient.auth.getUser(token);
  if (error || !user) return null;
  return user;
}

async function processActivity(
  supabaseAdmin: ReturnType<typeof createClient>,
  imoviewApiKey: string,
  action: string,
  taskId: string,
) {
  // Fetch task
  const { data: task, error: taskError } = await supabaseAdmin
    .from("lead_tasks")
    .select("*")
    .eq("id", taskId)
    .single();

  if (taskError || !task) {
    return jsonRes({ error: "Task não encontrada" }, 404);
  }

  // Get lead name
  const { data: lead } = await supabaseAdmin
    .from("leads")
    .select("name, phone, source")
    .eq("id", task.lead_id)
    .single();

  const leadName = lead?.name ?? "Lead";

  // Get agent's imoview code
  const { data: agentMap } = await supabaseAdmin
    .from("imoview_sync_map")
    .select("imoview_id")
    .eq("entity_type", "agent")
    .eq("local_id", task.user_id)
    .maybeSingle();

  const codigoUsuario = agentMap?.imoview_id ?? "";

  // ── ACTION: CREATE ──────────────────────────────────────────────
  if (action === "create") {
    const now = new Date();
    const endTime = new Date(now.getTime() + 60 * 60 * 1000); // +1h

    const payload = {
      titulo: mapTaskToTitle(task.task_type, leadName),
      codigoTipo: mapTaskToTipo(task.task_type),
      dataHoraInicio: now.toISOString().replace("T", " ").substring(0, 19),
      dataHoraFim: endTime.toISOString().replace("T", " ").substring(0, 19),
      textoNota: `Tarefa do sistema Pulse: ${task.task_type}. Corretor: ${codigoUsuario}`,
      codigoUsuario: codigoUsuario ? Number(codigoUsuario) : undefined,
    };

    console.log("[imoview-sync-activities] Creating activity:", JSON.stringify(payload));

    const res = await fetch(`${IMOVIEW_BASE}/Agenda/IncluirAtividade`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
      body: JSON.stringify(payload),
    });

    const resText = await res.text();
    let parsed: unknown;
    try { parsed = JSON.parse(resText); } catch { parsed = resText; }

    console.log("[imoview-sync-activities] Response:", res.status, resText);

    if (res.ok) {
      const imoviewId = typeof parsed === "object" && parsed !== null
        ? String((parsed as Record<string, unknown>).id ?? (parsed as Record<string, unknown>).Id ?? (parsed as Record<string, unknown>).codigo ?? "")
        : "";

      if (imoviewId) {
        await supabaseAdmin.from("imoview_sync_map").upsert(
          {
            entity_type: "activity",
            local_id: task.id,
            imoview_id: imoviewId,
            synced_at: new Date().toISOString(),
            metadata: { task_type: task.task_type, lead_id: task.lead_id },
          },
          { onConflict: "entity_type,local_id" },
        );
      }

      return jsonRes({ success: true, action: "create", imoview_id: imoviewId, response: parsed });
    }

    return jsonRes({ success: false, error: `HTTP ${res.status}: ${resText}` }, 502);
  }

  // ── ACTION: COMPLETE ────────────────────────────────────────────
  if (action === "complete") {
    const { data: activityMap } = await supabaseAdmin
      .from("imoview_sync_map")
      .select("imoview_id")
      .eq("entity_type", "activity")
      .eq("local_id", taskId)
      .maybeSingle();

    if (!activityMap?.imoview_id) {
      // No activity mapped — create one first, then complete
      console.log("[imoview-sync-activities] No existing activity, creating before completing");
      const createRes = await processActivity(supabaseAdmin, imoviewApiKey, "create", taskId);
      // If create failed, just log and return success (non-blocking)
      if (createRes.status !== 200) {
        console.warn("[imoview-sync-activities] Could not create activity before completing:", createRes.status);
        return jsonRes({ success: true, warning: "Activity not synced to Imoview" });
      }

      // Re-fetch mapping
      const { data: newMap } = await supabaseAdmin
        .from("imoview_sync_map")
        .select("imoview_id")
        .eq("entity_type", "activity")
        .eq("local_id", taskId)
        .maybeSingle();

      if (!newMap?.imoview_id) {
        return jsonRes({ success: true, warning: "Activity created but no ID returned" });
      }

      // Complete the newly created activity
      const completePayload = {
        codigo: Number(newMap.imoview_id),
        textoNota: `Tarefa concluída no Pulse em ${new Date().toISOString()}`,
      };

      const completeRes = await fetch(`${IMOVIEW_BASE}/Agenda/RealizarAtividade`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
        body: JSON.stringify(completePayload),
      });

      const completeText = await completeRes.text();
      console.log("[imoview-sync-activities] Complete response:", completeRes.status, completeText);

      return jsonRes({ success: true, action: "complete", created_and_completed: true });
    }

    const payload = {
      codigo: Number(activityMap.imoview_id),
      textoNota: `Tarefa concluída no Pulse em ${new Date().toISOString()}`,
    };

    console.log("[imoview-sync-activities] Completing activity:", JSON.stringify(payload));

    const res = await fetch(`${IMOVIEW_BASE}/Agenda/RealizarAtividade`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "chave": imoviewApiKey },
      body: JSON.stringify(payload),
    });

    const resText = await res.text();
    let parsed: unknown;
    try { parsed = JSON.parse(resText); } catch { parsed = resText; }

    console.log("[imoview-sync-activities] Complete response:", res.status, resText);

    if (res.ok) {
      return jsonRes({ success: true, action: "complete", response: parsed });
    }

    return jsonRes({ success: false, error: `HTTP ${res.status}: ${resText}` }, 502);
  }

  return jsonRes({ error: `Unknown action: ${action}` }, 400);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonRes({ error: "Method not allowed" }, 405);
  }

  try {
    const body = await req.json();
    const { action, task_id, internal_trigger } = body;

    if (!action || !task_id) {
      return jsonRes({ error: "action and task_id are required" }, 400);
    }

    const imoviewApiKey = Deno.env.get("IMOVIEW_API_KEY");
    if (!imoviewApiKey) {
      return jsonRes({ error: "IMOVIEW_API_KEY não configurada" }, 500);
    }

    let supabaseAdmin: ReturnType<typeof createClient>;

    // ── Internal trigger (from DB trigger or other edge function) ──
    if (internal_trigger === true) {
      if (!isServiceRoleCall(req)) {
        return jsonRes({ error: "Unauthorized: internal calls require service role" }, 401);
      }
      supabaseAdmin = getServiceRoleAdmin();
    } else {
      // ── User-authenticated call ──
      const user = await authenticateUser(req);
      if (!user) return jsonRes({ error: "Unauthorized" }, 401);
      supabaseAdmin = getServiceRoleAdmin();
    }

    // Check if Imoview integration is enabled
    const { data: settings } = await supabaseAdmin
      .from("integration_imoview_settings")
      .select("enabled")
      .limit(1)
      .maybeSingle();

    if (!settings?.enabled) {
      return jsonRes({ success: true, skipped: true, reason: "Imoview integration disabled" });
    }

    return await processActivity(supabaseAdmin, imoviewApiKey, action, task_id);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[imoview-sync-activities] error:", message);
    return jsonRes({ error: message }, 500);
  }
});