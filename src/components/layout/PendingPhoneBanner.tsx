import { useState, useEffect } from "react";
import { X, Phone, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface PendingLead {
  id: string;
  name: string;
  phone: string | null;
  whatsapp_remote_jid: string | null;
  first_message: string | null;
  created_at: string;
}

export function PendingPhoneBanner() {
  const [pendingLeads, setPendingLeads] = useState<PendingLead[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<PendingLead | null>(null);
  const [phoneInput, setPhoneInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchPending();

    // Subscribe to realtime changes instead of polling
    const channel = supabase
      .channel("pending-phone-leads")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leads" },
        () => { fetchPending(); }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  async function fetchPending() {
    // Fetch leads with NULL phone OR LID phone (@lid suffix) that are unassigned
    const { data } = await supabase
      .from("leads")
      .select("id, name, whatsapp_remote_jid, first_message, created_at, phone")
      .is("assigned_to", null)
      .eq("status", "novo")
      .order("created_at", { ascending: false })
      .limit(20);

    // Filter client-side: phone is null OR matches LID pattern
    const filtered = (data ?? []).filter(
      l => !l.phone || /\d+@lid/i.test(l.phone) || (l.phone && l.phone.endsWith("@lid"))
    );
    setPendingLeads(filtered.slice(0, 10));
  }

  function handleDismiss(id: string) {
    setDismissed(prev => new Set(prev).add(id));
  }

  function openFillPhone(lead: PendingLead) {
    setSelectedLead(lead);
    setPhoneInput("");
    setDialogOpen(true);
  }

  async function handleSavePhone() {
    if (!selectedLead || !phoneInput.trim()) return;
    setSaving(true);
    try {
      const cleanPhone = phoneInput.replace(/\D/g, "");
      if (cleanPhone.length < 10) {
        toast.error("Número inválido. Insira pelo menos 10 dígitos.");
        setSaving(false);
        return;
      }

      // Update lead phone
      const { error: updateError } = await supabase
        .from("leads")
        .update({ phone: cleanPhone, updated_at: new Date().toISOString() })
        .eq("id", selectedLead.id);

      if (updateError) throw updateError;

      // Trigger auto distribution
      const { data: distResult, error: distError } = await supabase.rpc("auto_distribute_lead", {
        p_lead_id: selectedLead.id,
      });

      if (distError) {
        console.warn("Distribution error:", distError);
        toast.warning("Telefone salvo, mas a distribuição falhou. Tente distribuir manualmente.");
      } else {
        const dist = distResult as any;
        if (dist?.success) {
          toast.success(`Lead "${selectedLead.name}" distribuído com sucesso!`);
        } else {
          toast.warning(`Telefone salvo. ${dist?.message || "Nenhum corretor disponível no momento."}`);
        }
      }

      // Also update conversation phone if exists
      if (selectedLead.whatsapp_remote_jid) {
        await supabase
          .from("whatsapp_conversations")
          .update({ phone: cleanPhone })
          .eq("remote_jid", selectedLead.whatsapp_remote_jid);
      }

      setDialogOpen(false);
      setSelectedLead(null);
      fetchPending();
    } catch (err: any) {
      toast.error("Erro ao salvar: " + (err.message || "erro desconhecido"));
    } finally {
      setSaving(false);
    }
  }

  const visibleLeads = pendingLeads.filter(l => !dismissed.has(l.id));
  if (visibleLeads.length === 0) return null;

  return (
    <>
      {visibleLeads.map(lead => (
        <div
          key={lead.id}
          className="bg-destructive/10 border border-destructive/30 text-destructive flex items-center justify-between gap-3 px-4 py-2.5 text-sm animate-in slide-in-from-top-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
            <span className="truncate">
              <strong>{lead.name}</strong> — Nº oculto (via anúncio). Preencha o telefone para distribuir.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="destructive"
              className="h-7 text-xs gap-1"
              onClick={() => openFillPhone(lead)}
            >
              <Phone className="h-3 w-3" />
              Preencher
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 hover:bg-destructive/20"
              onClick={() => handleDismiss(lead.id)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ))}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Preencher telefone do lead</DialogTitle>
          </DialogHeader>
          {selectedLead && (
            <div className="space-y-4">
              <div className="text-sm text-muted-foreground space-y-1">
                <p><strong>Nome:</strong> {selectedLead.name}</p>
                {selectedLead.first_message && (
                  <p><strong>Mensagem:</strong> {selectedLead.first_message.substring(0, 150)}</p>
                )}
                <p className="text-xs text-muted-foreground/70">
                  Verifique o número no WhatsApp e insira abaixo com DDD.
                </p>
              </div>
              <Input
                placeholder="Ex: 47999998888"
                value={phoneInput}
                onChange={e => setPhoneInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleSavePhone()}
                autoFocus
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleSavePhone} disabled={saving || !phoneInput.trim()}>
              {saving ? "Salvando..." : "Salvar e Distribuir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
