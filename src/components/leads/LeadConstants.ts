// Shared constants for Lead module
export type LeadStatus = "novo" | "em_atendimento" | "qualificado" | "perdido" | "duplicado";

/** Detect Meta LID (Link ID) phones from click-to-WhatsApp ads */
export function isLidPhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  return /\d+@lid/i.test(phone) || phone.endsWith("@lid");
}

/** Format phone for display — shows friendly text for LID numbers */
export function displayPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  if (isLidPhone(phone)) return "Nº oculto (via anúncio)";
  return phone;
}


export const KANBAN_COLUMNS = [
  { key: "novo", label: "Novo", color: "bg-primary/5 border-primary/20", dotColor: "bg-primary" },
  { key: "em_atendimento", label: "Em Atendimento", color: "bg-warning/5 border-warning/20", dotColor: "bg-warning" },
  { key: "qualificado", label: "Visita agendada", color: "bg-success/5 border-success/20", dotColor: "bg-success" },
  { key: "perdido", label: "Perdido", color: "bg-destructive/5 border-destructive/20", dotColor: "bg-destructive" },
  { key: "duplicado", label: "Duplicado", color: "bg-muted/50 border-border", dotColor: "bg-muted-foreground" },
];

export const statusLabels: Record<string, string> = {
  novo: "Novo",
  em_atendimento: "Em Atendimento",
  qualificado: "Visita agendada",
  perdido: "Perdido",
  duplicado: "Duplicado",
};

export const sourceLabels: Record<string, string> = {
  meta_ads: "Meta Ads",
  google_ads: "Google Ads",
  whatsapp_organico: "WhatsApp Orgânico",
  landing_page: "Landing Page",
  formulario_site: "Formulário Site",
  relacionamento: "Relacionamento",
  manual: "Manual",
};

/** Resolves the logical origin of a lead based on source + source_channel + campaign */
export function resolveLeadOrigin(lead: { source: string; source_channel?: string | null; campaign?: string | null }): string {
  const src = (lead.source ?? "").toLowerCase();
  const ch = (lead.source_channel ?? "").toLowerCase();
  const camp = (lead.campaign ?? "").toLowerCase();

  // Google Ads: explicit channel or campaign prefix
  if (ch === "google_ads" || src === "google_ads" || camp.startsWith("google ads")) return "google_ads";

  // Landing Page without google_ads channel
  if (src === "landing_page") return "landing_page";

  // WhatsApp with Meta campaign (paid)
  if (src === "whatsapp" && camp && !camp.startsWith("google ads")) return "meta_ads";

  // WhatsApp organic (no campaign or channel = whatsapp/site)
  if (src === "whatsapp") return "whatsapp_organico";

  // Website form
  if (src === "website_form") return "formulario_site";

  // Meta Ads explicit
  if (src === "meta_ads") return "meta_ads";

  // Manual
  if (src === "manual") return "manual";

  // Fallback: raw URLs from google
  if (src.includes("google")) return "google_ads";

  return "manual";
}

export const taskLabels: Record<string, string> = {
  FIRST_MESSAGE_SENT: "1ª Mensagem Enviada",
  FOLLOWUP_SCHEDULED: "Follow-up Agendado",
  OBJECTION_LOGGED: "Objeção Registrada",
  FOLLOWUP_DONE: "Follow-up Realizado",
  VISIT_SCHEDULED: "Visita Agendada",
  PROPOSAL_SENT: "Proposta Enviada",
  NEW_FORM_SUBMISSION: "Novo Formulário Preenchido",
  PROPERTY_INTEREST: "Imóvel de Interesse",
};

export const ALL_TASK_TYPES = ["FIRST_MESSAGE_SENT", "FOLLOWUP_SCHEDULED", "OBJECTION_LOGGED", "FOLLOWUP_DONE", "VISIT_SCHEDULED", "PROPOSAL_SENT", "NEW_FORM_SUBMISSION", "PROPERTY_INTEREST"];

export const STAGE_TASKS: Record<string, { type: string; label: string }[]> = {
  em_atendimento: [
    { type: "FIRST_MESSAGE_SENT", label: "1ª Mensagem Enviada" },
    { type: "PROPERTY_INTEREST", label: "Imóvel de Interesse" },
    { type: "FOLLOWUP_SCHEDULED", label: "Follow-up Agendado" },
  ],
  qualificado: [
    { type: "OBJECTION_LOGGED", label: "Objeção Registrada" },
    { type: "VISIT_SCHEDULED", label: "Visita Agendada" },
    { type: "PROPOSAL_SENT", label: "Proposta Enviada" },
    { type: "FOLLOWUP_DONE", label: "Follow-up Realizado" },
  ],
  perdido: [
    { type: "OBJECTION_LOGGED", label: "Objeção Registrada" },
  ],
  duplicado: [],
  novo: [],
};

export const EVENT_ACTION_LABELS: Record<string, string> = {
  INTAKE_CREATED: "Lead recebido",
  INTAKE_DEDUPLICATED: "Lead duplicado — tarefa criada",
  INTAKE_REACTIVATED: "Lead reativado (novo formulário)",
  LEAD_AUTO_DISTRIBUTED: "Lead distribuído automaticamente",
  AUTO_DISTRIBUTED: "Lead distribuído automaticamente",
  LEAD_ASSIGNED: "Lead atribuído",
  LEAD_TRANSFERRED: "Lead transferido",
  LEAD_WON: "Lead ganho",
  LEAD_LOST: "Lead perdido",
  TASK_COMPLETED: "Tarefa concluída",
  SLA_TIMEOUT: "SLA expirado",
  LEAD_DISTRIBUTED: "Lead redistribuído (SLA)",
  VISIT_SCHEDULED: "Visita agendada",
  PROPOSAL_SENT: "Proposta enviada",
  STATUS_CHANGED: "Status alterado",
  LEAD_RESET_TO_POOL: "Lead devolvido ao pool",
  LEAD_MARKED_LOCACAO: "Lead marcado como locação",
  MARKETING_REQUEST_CREATED: "Solicitação de marketing criada",
  LEAD_RENTAL_AUTO_REDIRECTED: "Lead redirecionado para locação",
  LEAD_POOL_DISTRIBUTED: "Lead distribuído do pool",
  LEAD_IMPORTED_FROM_IMOVIEW: "Lead importado do Imoview",
  IMOVIEW_AGENT_SYNC: "Corretor sincronizado com Imoview",
  LEAD_SENT_TO_RENTAL: "Lead enviado para locação",
  LEAD_QUALIFIED: "Lead qualificado",
  LEAD_MARKED_DUPLICADO: "Lead marcado como duplicado",
  OBJECTION_LOGGED: "Objeção registrada",
  FOLLOWUP_SCHEDULED: "Follow-up agendado",
  FOLLOWUP_DONE: "Follow-up realizado",
  FIRST_MESSAGE_SENT: "1ª Mensagem enviada",
  NEW_FORM_SUBMISSION: "Novo formulário preenchido",
};

export function maskPhone(phone: string) {
  if (phone.length <= 6) return "•".repeat(phone.length);
  return phone.slice(0, 4) + "•".repeat(Math.max(phone.length - 6, 1)) + phone.slice(-2);
}

export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!domain) return "•••@•••";
  return local.slice(0, 2) + "•••@" + domain;
}

export function formatEventAction(action: string): string {
  return EVENT_ACTION_LABELS[action] ?? action.replace(/_/g, " ");
}

export function formatEventDescription(action: string, meta: Record<string, any>, profileMap?: Record<string, string>): string {
  const resolveName = (uuid: string) => profileMap?.[uuid] ?? "corretor";
  switch (action) {
    case "INTAKE_CREATED":
      return `Origem: ${meta.source ?? "desconhecida"}${meta.campaign ? ` · Campanha: ${meta.campaign}` : ""}${meta.property_name ? ` · Imóvel: ${meta.property_name}` : ""}`;
    case "LEAD_AUTO_DISTRIBUTED":
    case "AUTO_DISTRIBUTED":
    case "LEAD_POOL_DISTRIBUTED":
    case "LEAD_ASSIGNED": {
      const parts: string[] = [];
      const prevName = meta.previous_user_name ?? (meta.previous_user ? resolveName(meta.previous_user) : null);
      const newName = meta.assigned_to_name ?? (meta.assigned_to ? resolveName(meta.assigned_to) : null);
      if (prevName) parts.push(`De: ${prevName}`);
      if (newName) parts.push(`Para: ${newName}`);
      else parts.push("Atribuído a um corretor");
      if (meta.released_count) parts.push(`Lead nº ${meta.released_count} do dia`);
      if (meta.distribution_mode) parts.push(`Modo: ${meta.distribution_mode}`);
      return parts.join(" · ");
    }
    case "LEAD_DISTRIBUTED": {
      const parts: string[] = [];
      if (meta.from) parts.push(`De: ${meta.from}`);
      if (meta.to) parts.push(`Para: ${meta.to}`);
      if (meta.reason) parts.push(meta.reason);
      if (meta.excluded_previous_count) parts.push(`${meta.excluded_previous_count} corretor(es) já tentaram`);
      return parts.length > 0 ? parts.join(" · ") : "Redistribuído automaticamente";
    }
    case "LEAD_TRANSFERRED":
      return `Transferido para ${meta.to_name ?? "outro corretor"}${meta.from_user ? ` · De: ${resolveName(meta.from_user)}` : ""}`;
    case "SLA_TIMEOUT":
      return `${meta.reason ?? "Tempo de atendimento expirado"}${meta.lead_name ? ` · ${meta.lead_name}` : ""}`;
    case "LEAD_LOST":
      return `Motivo: ${meta.reason ?? meta.objection ?? "não informado"}${meta.previous_status ? ` · Status anterior: ${meta.previous_status}` : ""}`;
    case "LEAD_WON":
      return `Imóvel: ${meta.property_code ?? "—"} · Valor: ${meta.sale_value ?? "—"}`;
    case "TASK_COMPLETED": {
      const parts: string[] = [taskLabels[meta.task_type] ?? meta.task_type];
      if (meta.points_earned) parts.push(`+${meta.points_earned} pts`);
      // Show task payload details (objection text, visit date, etc.)
      if (meta.payload) {
        const p = meta.payload;
        if (p.objection) parts.push(`Objeção: ${p.objection}`);
        if (p.visit_date) parts.push(`Data visita: ${p.visit_date}`);
        if (p.visit_notes || p.notes) parts.push(p.visit_notes || p.notes);
        if (p.proposal_value) parts.push(`Valor proposta: ${p.proposal_value}`);
      }
      return parts.join(" · ");
    }
    case "VISIT_SCHEDULED":
      return `Data: ${meta.date ?? meta.event_date ?? "—"}${meta.time ? ` às ${meta.time}` : ""}${meta.notes ? ` · ${meta.notes}` : ""}${meta.location ? ` · Local: ${meta.location}` : ""}`;
    case "PROPOSAL_SENT":
      return `Imóvel: ${meta.property_code ?? "—"} · Valor: ${meta.proposal_value ?? "—"}`;
    case "INTAKE_DEDUPLICATED":
      return `Nome: ${meta.incoming_name ?? "—"} · Origem: ${meta.source ?? "—"}${meta.form_fields ? " · Tarefa criada para o corretor" : ""}`;
    case "INTAKE_REACTIVATED":
      return `Lead reativado: ${meta.reason === "has_completed_sale" ? "já teve venda concluída" : "estava perdido"} · Redistribuído`;
    case "STATUS_CHANGED": {
      const parts: string[] = [`De: ${statusLabels[meta.from] ?? meta.from ?? "—"} → Para: ${statusLabels[meta.to] ?? meta.to ?? "—"}`];
      if (meta.objection) parts.push(`Objeção: ${meta.objection}`);
      if (meta.reason) parts.push(`Motivo: ${meta.reason}`);
      return parts.join(" · ");
    }
    case "LEAD_RESET_TO_POOL":
      return `Motivo: ${meta.reason === "admin_status_change" ? "Alteração pelo admin" : meta.reason ?? "—"}${meta.previous_status ? ` · Status anterior: ${statusLabels[meta.previous_status] ?? meta.previous_status}` : ""}`;
    case "LEAD_MARKED_LOCACAO":
      return `Categoria: locação`;
    case "LEAD_RENTAL_AUTO_REDIRECTED":
      return `Imóvel: ${meta.property_code ?? "—"}${meta.target_phone ? ` · Notificado: ${meta.target_phone}` : ""}`;
    case "LEAD_IMPORTED_FROM_IMOVIEW":
      return `Atendimento: ${meta.imoview_atendimento ?? "—"}${meta.finalidade ? ` · ${meta.finalidade}` : ""}${meta.midia ? ` · Mídia: ${meta.midia}` : ""}`;
    case "IMOVIEW_AGENT_SYNC": {
      const prevAgent = meta.previous_agent ? resolveName(meta.previous_agent) : "—";
      const newAgent = meta.new_agent ? resolveName(meta.new_agent) : "—";
      return `Corretor alterado de ${prevAgent} para ${newAgent} (sincronização Imoview)`;
    }
    case "LEAD_QUALIFIED":
      return `${meta.qualification ?? ""}${meta.price_range ? ` · Faixa: ${meta.price_range}` : ""}${meta.region ? ` · Região: ${meta.region}` : ""}`;
    case "OBJECTION_LOGGED":
      return `${meta.objection ?? meta.text ?? ""}`;
    default: {
      const entries = Object.entries(meta).filter(([k, v]) => v != null && v !== "" && k !== "form_fields" && k !== "raw_keys");
      if (entries.length === 0) return "";
      return entries.map(([k, v]) => {
        // Try to resolve UUIDs to names
        if (typeof v === "string" && profileMap?.[v]) return `${k.replace(/_/g, " ")}: ${profileMap[v]}`;
        if (typeof v === "object") return `${k.replace(/_/g, " ")}: ${JSON.stringify(v)}`;
        return `${k.replace(/_/g, " ")}: ${v}`;
      }).join(" · ");
    }
  }
}
