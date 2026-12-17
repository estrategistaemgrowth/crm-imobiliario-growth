import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Copy, Check, Loader2, Link2, X, Search, User } from "lucide-react";
import { toast } from "sonner";

function generateSlug(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for (let i = 0; i < 8; i++) result += chars[Math.floor(Math.random() * chars.length)];
  return result;
}

interface CreateListModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedCodes: string[];
  onCreated: () => void;
  leadId?: string;
  leadName?: string;
}

export function CreateListModal({ open, onOpenChange, selectedCodes, onCreated, leadId: propLeadId, leadName: propLeadName }: CreateListModalProps) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Lead search
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(propLeadId ?? null);
  const [selectedLeadName, setSelectedLeadName] = useState<string | null>(propLeadName ?? null);
  const [leadSearch, setLeadSearch] = useState("");
  const [leadResults, setLeadResults] = useState<{ id: string; name: string; phone: string | null }[]>([]);
  const [searchingLeads, setSearchingLeads] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchTimeout = useRef<ReturnType<typeof setTimeout>>();
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Reset when modal opens
  useEffect(() => {
    if (open) {
      setSelectedLeadId(propLeadId ?? null);
      setSelectedLeadName(propLeadName ?? null);
      setLeadSearch("");
      setLeadResults([]);
    }
  }, [open, propLeadId, propLeadName]);

  // Search leads with debounce
  useEffect(() => {
    if (leadSearch.length < 2) {
      setLeadResults([]);
      setShowDropdown(false);
      return;
    }
    clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(async () => {
      setSearchingLeads(true);
      const { data } = await supabase
        .from("leads")
        .select("id, name, phone")
        .ilike("name", `%${leadSearch}%`)
        .order("created_at", { ascending: false })
        .limit(8);
      setLeadResults(data ?? []);
      setShowDropdown(true);
      setSearchingLeads(false);
    }, 300);
    return () => clearTimeout(searchTimeout.current);
  }, [leadSearch]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const effectiveLeadId = selectedLeadId ?? propLeadId;

  async function handleCreate() {
    if (!title.trim() || !user) return;
    setSaving(true);
    const slug = generateSlug();

    const { error } = await supabase.from("property_lists").insert({
      slug,
      title: title.trim(),
      agent_id: user.id,
      property_codes: selectedCodes,
      ...(effectiveLeadId ? { lead_id: effectiveLeadId } : {}),
    });

    if (error) {
      toast.error("Erro ao criar lista: " + error.message);
      setSaving(false);
      return;
    }

    const link = `${window.location.origin}/lista/${slug}`;
    setCreatedLink(link);
    setSaving(false);
    toast.success("Lista criada com sucesso!");
  }

  function handleCopy() {
    if (!createdLink) return;
    navigator.clipboard.writeText(createdLink);
    setCopied(true);
    toast.success("Link copiado!");
    setTimeout(() => setCopied(false), 2000);
  }

  function handleClose() {
    if (createdLink) {
      onCreated();
    }
    setTitle("");
    setCreatedLink(null);
    setCopied(false);
    setSelectedLeadId(null);
    setSelectedLeadName(null);
    setLeadSearch("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-primary" />
            {createdLink ? "Lista Criada!" : "Criar Lista de Imóveis"}
          </DialogTitle>
          <DialogDescription>
            {createdLink
              ? "Compartilhe o link com seu cliente"
              : `${selectedCodes.length} imóvel(is) selecionado(s)`}
          </DialogDescription>
        </DialogHeader>

        {!createdLink ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Título da lista *</label>
              <Input
                placeholder='Ex: "Opções para João - 3 quartos Itapoã"'
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            {/* Lead selector */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Vincular a um lead (opcional)</label>
              {selectedLeadId && selectedLeadName ? (
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-primary/5 border border-primary/20">
                  <User className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-sm font-medium truncate flex-1">{selectedLeadName}</span>
                  {!propLeadId && (
                    <button
                      className="rounded-full hover:bg-destructive/20 p-0.5"
                      onClick={() => { setSelectedLeadId(null); setSelectedLeadName(null); setLeadSearch(""); }}
                    >
                      <X className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="relative" ref={dropdownRef}>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Buscar lead por nome..."
                      value={leadSearch}
                      onChange={(e) => setLeadSearch(e.target.value)}
                      onFocus={() => { if (leadResults.length > 0) setShowDropdown(true); }}
                      className="pl-9"
                    />
                    {searchingLeads && <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />}
                  </div>
                  {showDropdown && leadResults.length > 0 && (
                    <div className="absolute z-50 w-full mt-1 bg-popover border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {leadResults.map((l) => (
                        <button
                          key={l.id}
                          className="w-full text-left px-3 py-2 hover:bg-accent text-sm flex items-center gap-2 transition-colors"
                          onClick={() => {
                            setSelectedLeadId(l.id);
                            setSelectedLeadName(l.name);
                            setShowDropdown(false);
                            setLeadSearch("");
                          }}
                        >
                          <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="font-medium truncate">{l.name}</span>
                          {l.phone && <span className="text-xs text-muted-foreground ml-auto shrink-0">{l.phone}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {showDropdown && leadSearch.length >= 2 && leadResults.length === 0 && !searchingLeads && (
                    <div className="absolute z-50 w-full mt-1 bg-popover border rounded-lg shadow-lg p-3 text-sm text-muted-foreground text-center">
                      Nenhum lead encontrado
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Imóveis selecionados</label>
              <div className="flex flex-wrap gap-1.5">
                {selectedCodes.map((code) => (
                  <Badge key={code} variant="secondary" className="text-xs">{code}</Badge>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 p-3 rounded-lg bg-muted border">
              <code className="text-xs flex-1 break-all">{createdLink}</code>
              <Button size="icon" variant="ghost" onClick={handleCopy} className="shrink-0">
                {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <Button variant="outline" className="w-full gap-2" onClick={() => {
              if (!createdLink) return;
              const slug = createdLink.split("/lista/")[1];
              window.open(`/lista/${slug}`, "_blank");
            }}>
              <Link2 className="h-4 w-4" />
              Abrir Lista no Sistema
            </Button>
            <Button variant="outline" className="w-full gap-2" onClick={() => {
              const msg = `🏠 Selecionei alguns imóveis para você!\n\n👉 ${createdLink}`;
              window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
            }}>
              Enviar via WhatsApp
            </Button>
          </div>
        )}

        <DialogFooter>
          {!createdLink ? (
            <>
              <Button variant="ghost" onClick={handleClose}>Cancelar</Button>
              <Button onClick={handleCreate} disabled={!title.trim() || saving} className="gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Gerar Link
              </Button>
            </>
          ) : (
            <Button onClick={handleClose}>Fechar</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
