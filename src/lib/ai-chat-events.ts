// Simple event emitter for opening the floating AI chat with lead context
type LeadContext = {
  id?: string;
  name: string;
  price_range?: string | null;
  region?: string | null;
  notes?: string | null;
  objection?: string | null;
  property_code?: string | null;
  source?: string;
  whatsapp_remote_jid?: string | null;
};

type Listener = (lead: LeadContext) => void;

const listeners = new Set<Listener>();

export function onOpenAIChat(fn: Listener) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function openAIChatWithLead(lead: LeadContext) {
  listeners.forEach((fn) => fn(lead));
}
