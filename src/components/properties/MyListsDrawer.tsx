import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from "@/components/ui/sheet";
import {
  Copy, Check, Trash2, ExternalLink, Calendar, User,
  Phone, Loader2, Link2, Eye, ChevronDown, ChevronUp, Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

interface PropertyList {
  id: string;
  slug: string;
  title: string;
  property_codes: string[];
  created_at: string;
}

interface VisitRequest {
  id: string;
  property_code: string;
  client_name: string;
  client_phone: string;
  preferred_date: string | null;
  message: string | null;
  created_at: string;
}

interface MyListsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditList?: (listId: string, codes: string[]) => void;
}

export function MyListsDrawer({ open, onOpenChange, onEditList }: MyListsDrawerProps) {
  const { user } = useAuth();
  const [lists, setLists] = useState<PropertyList[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedList, setExpandedList] = useState<string | null>(null);
  const [visits, setVisits] = useState<Record<string, VisitRequest[]>>({});
  const [loadingVisits, setLoadingVisits] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !user) return;
    fetchLists();
  }, [open, user]);

  async function fetchLists() {
    setLoading(true);
    const { data } = await supabase
      .from("property_lists")
      .select("*")
      .eq("agent_id", user!.id)
      .order("created_at", { ascending: false });
    setLists((data as PropertyList[]) ?? []);
    setLoading(false);
  }

  async function toggleExpand(listId: string) {
    if (expandedList === listId) {
      setExpandedList(null);
      return;
    }
    setExpandedList(listId);
    if (!visits[listId]) {
      setLoadingVisits(listId);
      const { data } = await supabase
        .from("property_list_visits")
        .select("*")
        .eq("list_id", listId)
        .order("created_at", { ascending: false });
      setVisits((prev) => ({ ...prev, [listId]: (data as VisitRequest[]) ?? [] }));
      setLoadingVisits(null);
    }
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from("property_lists").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao excluir lista");
      return;
    }
    toast.success("Lista excluída");
    setLists((prev) => prev.filter((l) => l.id !== id));
  }

  function copyLink(slug: string) {
    const link = `${window.location.origin}/lista/${slug}`;
    navigator.clipboard.writeText(link);
    setCopied(slug);
    toast.success("Link copiado!");
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-primary" />
            Minhas Listas
          </SheetTitle>
          <SheetDescription>Listas de imóveis compartilháveis</SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-3">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : lists.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">
              Nenhuma lista criada ainda
            </div>
          ) : (
            lists.map((list) => {
              const listVisits = visits[list.id] ?? [];
              const isExpanded = expandedList === list.id;

              return (
                <div key={list.id} className="rounded-lg border bg-card overflow-hidden">
                  {/* List header */}
                  <div className="p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium text-sm truncate">{list.title}</h4>
                        <p className="text-xs text-muted-foreground">
                          {list.property_codes.length} imóvel(is) · {format(new Date(list.created_at), "dd/MM/yyyy", { locale: ptBR })}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => copyLink(list.slug)}>
                          {copied === list.slug ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7"
                          onClick={() => window.open(`/lista/${list.slug}`, "_blank")}>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                        {onEditList && (
                          <Button size="icon" variant="ghost" className="h-7 w-7" title="Editar lista"
                            onClick={() => { onEditList(list.id, list.property_codes); onOpenChange(false); }}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => handleDelete(list.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {list.property_codes.slice(0, 5).map((code) => (
                        <Badge key={code} variant="secondary" className="text-[10px]">{code}</Badge>
                      ))}
                      {list.property_codes.length > 5 && (
                        <Badge variant="outline" className="text-[10px]">+{list.property_codes.length - 5}</Badge>
                      )}
                    </div>

                    {/* Expand visits */}
                    <Button variant="ghost" size="sm" className="w-full gap-2 h-7 text-xs"
                      onClick={() => toggleExpand(list.id)}>
                      <Eye className="h-3.5 w-3.5" />
                      Solicitações de visita
                      {listVisits.length > 0 && (
                        <Badge className="h-4 w-4 p-0 flex items-center justify-center text-[9px] rounded-full">
                          {listVisits.length}
                        </Badge>
                      )}
                      {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </Button>
                  </div>

                  {/* Visits */}
                  {isExpanded && (
                    <div className="border-t bg-muted/30 p-3 space-y-2">
                      {loadingVisits === list.id ? (
                        <div className="flex items-center justify-center py-4">
                          <Loader2 className="h-4 w-4 animate-spin" />
                        </div>
                      ) : listVisits.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-2">Nenhuma solicitação ainda</p>
                      ) : (
                        listVisits.map((v) => (
                          <div key={v.id} className="rounded-md bg-background border p-2.5 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-medium flex items-center gap-1.5">
                                <User className="h-3.5 w-3.5 text-primary" />
                                {v.client_name}
                              </span>
                              <Badge variant="secondary" className="text-[10px]">{v.property_code}</Badge>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Phone className="h-3 w-3" /> {v.client_phone}
                              </span>
                              {v.preferred_date && (
                                <span className="flex items-center gap-1">
                                  <Calendar className="h-3 w-3" /> {format(new Date(v.preferred_date + "T12:00:00"), "dd/MM/yyyy")}
                                </span>
                              )}
                            </div>
                            {v.message && <p className="text-xs text-muted-foreground italic">"{v.message}"</p>}
                            <div className="flex gap-2 pt-1">
                              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                                onClick={() => window.open(`https://wa.me/55${v.client_phone.replace(/\D/g, "")}`, "_blank")}>
                                Responder WhatsApp
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
