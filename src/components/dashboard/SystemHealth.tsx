import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  Activity, Wifi, WifiOff, Users, TrendingUp, Loader2, RefreshCw, CheckCircle, XCircle, Clock,
  Inbox, Send, AlertTriangle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

interface SyncLog {
  id: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  items_processed: number;
  items_errored: number;
}

type ModalType = "leads_today" | "online_corretores" | "imoview" | "pool_leads" | "stuck_leads" | null;

export function SystemHealth() {
  const { isAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [leadsToday, setLeadsToday] = useState(0);
  const [totalCorretores, setTotalCorretores] = useState(0);
  const [imoviewEnabled, setImoviewEnabled] = useState(false);
  const [lastSync, setLastSync] = useState<SyncLog | null>(null);
  const [poolLeads, setPoolLeads] = useState<{ id: string; name: string; source: string; created_at: string }[]>([]);
  const [stuckLeads, setStuckLeads] = useState<{ id: string; name: string; source: string; phone: string | null; created_at: string; assignment_count: number }[]>([]);
  const [distributing, setDistributing] = useState(false);
  const [modal, setModal] = useState<ModalType>(null);

  // Modal detail data
  const [modalLeads, setModalLeads] = useState<{ id: string; name: string; source: string; created_at: string }[]>([]);
  const [modalCorretores, setModalCorretores] = useState<{ name: string; email: string | null; updated_at: string }[]>([]);
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    if (isAdmin) fetchAll();
  }, [isAdmin]);

  async function fetchAll() {
    setLoading(true);
    try {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      

      const [leadsRes, corretoresRes, imoviewRes, syncRes, poolRes, stuckRes] = await Promise.all([
        supabase.from("leads").select("id", { count: "exact" }).gte("created_at", today),
        supabase.from("user_roles").select("user_id", { count: "exact" }).eq("role", "corretor"),
        supabase.from("integration_imoview_settings").select("enabled").limit(1).maybeSingle(),
        supabase.from("integration_sync_logs").select("id, status, started_at, finished_at, items_processed, items_errored").order("started_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("leads").select("id, name, source, created_at").is("assigned_to", null).eq("status", "novo").order("created_at", { ascending: true }),
        supabase.rpc("get_stuck_pool_leads"),
      ]);

      setLeadsToday(leadsRes.count ?? 0);
      setTotalCorretores(corretoresRes.count ?? 0);
      setImoviewEnabled(imoviewRes.data?.enabled ?? false);
      setLastSync((syncRes.data as SyncLog) ?? null);
      setPoolLeads((poolRes.data as any[]) ?? []);
      setStuckLeads((stuckRes.data as any[]) ?? []);
    } finally {
      setLoading(false);
    }
  }

  async function openModal(type: ModalType) {
    setModal(type);
    setModalLoading(true);
    try {
      if (type === "leads_today") {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        const { data } = await supabase
          .from("leads")
          .select("id, name, source, created_at")
          .gte("created_at", today)
          .order("created_at", { ascending: false });
        setModalLeads((data as any[]) ?? []);
      } else if (type === "online_corretores") {
        const { data: roles } = await supabase
          .from("user_roles")
          .select("user_id")
          .eq("role", "corretor");
        const userIds = (roles ?? []).map((r: any) => r.user_id);
        if (userIds.length > 0) {
          const { data: profiles } = await supabase
            .from("profiles")
            .select("id, name, email")
            .in("id", userIds);
          setModalCorretores(
            (profiles ?? []).map((p: any) => ({
              name: p.name,
              email: p.email,
              updated_at: "",
            }))
          );
        } else {
          setModalCorretores([]);
        }
      }
    } finally {
      setModalLoading(false);
    }
  }

  if (!isAdmin) return null;

  if (loading) {
    return (
      <div className="rounded-xl border bg-card p-6 space-y-4">
        <Skeleton className="h-5 w-48" />
        <div className="grid gap-4 md:grid-cols-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
            <span className="font-semibold text-sm sm:text-base">Saúde do Sistema</span>
          </div>
          <Button variant="ghost" size="sm" className="gap-1.5 text-xs h-8" onClick={fetchAll}>
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar
          </Button>
        </div>

        <div className="p-3 sm:p-5 grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-5">
          {/* Leads hoje */}
          <div
            className="rounded-lg border bg-muted/20 p-3 sm:p-4 cursor-pointer hover:border-primary/40 hover:shadow-sm transition-all"
            onClick={() => openModal("leads_today")}
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              <span className="text-[11px] sm:text-xs text-muted-foreground font-medium">Leads Hoje</span>
            </div>
            <p className="text-xl sm:text-2xl font-bold">{leadsToday}</p>
          </div>

          {/* Corretores */}
          <div
            className="rounded-lg border bg-muted/20 p-3 sm:p-4 cursor-pointer hover:border-success/40 hover:shadow-sm transition-all"
            onClick={() => openModal("online_corretores")}
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <Users className="h-3.5 w-3.5 text-success" />
              <span className="text-[11px] sm:text-xs text-muted-foreground font-medium">Corretores</span>
            </div>
            <p className="text-xl sm:text-2xl font-bold">{totalCorretores}</p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">Total de vendas</p>
          </div>

          {/* Imoview */}
          <div
            className="rounded-lg border bg-muted/20 p-3 sm:p-4 cursor-pointer hover:border-primary/40 hover:shadow-sm transition-all"
            onClick={() => openModal("imoview")}
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              {imoviewEnabled ? <Wifi className="h-3.5 w-3.5 text-success" /> : <WifiOff className="h-3.5 w-3.5 text-muted-foreground" />}
              <span className="text-[11px] sm:text-xs text-muted-foreground font-medium">Imoview</span>
            </div>
            <Badge variant={imoviewEnabled ? "default" : "secondary"} className="text-[10px] sm:text-xs">
              {imoviewEnabled ? "Ativo" : "Inativo"}
            </Badge>
            {lastSync && (
              <p className="text-[10px] sm:text-xs text-muted-foreground mt-1.5 line-clamp-1">
                Último sync: {formatDistanceToNow(new Date(lastSync.started_at), { addSuffix: true, locale: ptBR })}
              </p>
            )}
          </div>

          {/* Leads no Pool */}
          <div
            className={`rounded-lg border p-3 sm:p-4 cursor-pointer hover:shadow-sm transition-all ${poolLeads.length > 0 ? "bg-warning/5 border-warning/30 hover:border-warning/50" : "bg-muted/20 hover:border-primary/40"}`}
            onClick={() => openModal("pool_leads")}
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <Inbox className={`h-3.5 w-3.5 ${poolLeads.length > 0 ? "text-warning" : "text-muted-foreground"}`} />
              <span className="text-[11px] sm:text-xs text-muted-foreground font-medium">Leads no Pool</span>
            </div>
            <p className="text-xl sm:text-2xl font-bold">{poolLeads.length}</p>
            {poolLeads.length > 0 && (
              <p className="text-[10px] sm:text-xs text-warning mt-0.5">Sem corretor atribuído</p>
            )}
          </div>

          {/* Leads Travados */}
          <div
            className={`rounded-lg border p-3 sm:p-4 cursor-pointer hover:shadow-sm transition-all ${stuckLeads.length > 0 ? "bg-destructive/5 border-destructive/30 hover:border-destructive/50 animate-pulse" : "bg-muted/20 hover:border-primary/40"}`}
            onClick={() => openModal("stuck_leads")}
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <AlertTriangle className={`h-3.5 w-3.5 ${stuckLeads.length > 0 ? "text-destructive" : "text-muted-foreground"}`} />
              <span className="text-[11px] sm:text-xs text-muted-foreground font-medium">Leads Travados</span>
            </div>
            <p className="text-xl sm:text-2xl font-bold">{stuckLeads.length}</p>
            {stuckLeads.length > 0 && (
              <p className="text-[10px] sm:text-xs text-destructive mt-0.5">Limite de redistribuições</p>
            )}
          </div>
        </div>
      </div>

      {/* Detail Modals */}
      <Dialog open={modal !== null} onOpenChange={(open) => { if (!open) setModal(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>
              {modal === "leads_today" && "Leads Capturados Hoje"}
              {modal === "online_corretores" && "Corretores de Vendas"}
              {modal === "imoview" && "Status Imoview"}
              {modal === "pool_leads" && `Leads no Pool (${poolLeads.length})`}
              {modal === "stuck_leads" && `Leads Travados (${stuckLeads.length})`}
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto">
            {modalLoading ? (
              <div className="flex items-center justify-center h-32">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : modal === "leads_today" ? (
              modalLeads.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">Nenhum lead hoje.</p>
              ) : (
                <div className="space-y-2">
                  {modalLeads.map((lead) => (
                    <div key={lead.id} className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between">
                      <div>
                        <p className="font-medium text-sm">{lead.name}</p>
                        <p className="text-xs text-muted-foreground">Origem: {lead.source}</p>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(lead.created_at), { addSuffix: true, locale: ptBR })}
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : modal === "online_corretores" ? (
              modalCorretores.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">Nenhum corretor cadastrado.</p>
              ) : (
                <div className="space-y-2">
                  {modalCorretores.map((c, i) => (
                    <div key={i} className="rounded-lg border bg-muted/30 p-3 flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                        <Users className="h-4 w-4 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">{c.name}</p>
                        {c.email && <p className="text-xs text-muted-foreground">{c.email}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : modal === "imoview" ? (
              <div className="space-y-4">
                <div className="rounded-lg border p-4 flex items-center gap-3">
                  {imoviewEnabled ? <CheckCircle className="h-5 w-5 text-success" /> : <XCircle className="h-5 w-5 text-destructive" />}
                  <div>
                    <p className="font-medium text-sm">Integração {imoviewEnabled ? "Ativa" : "Inativa"}</p>
                    <p className="text-xs text-muted-foreground">
                      {imoviewEnabled ? "Os dados estão sendo sincronizados automaticamente." : "A integração está desabilitada nas configurações."}
                    </p>
                  </div>
                </div>
                {lastSync && (
                  <div className="rounded-lg border p-4 space-y-2">
                    <p className="font-medium text-sm flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      Última Sincronização
                    </p>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Status</p>
                        <Badge variant={lastSync.status === "completed" ? "default" : "destructive"} className="text-xs mt-0.5">
                          {lastSync.status}
                        </Badge>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Quando</p>
                        <p className="font-medium">{formatDistanceToNow(new Date(lastSync.started_at), { addSuffix: true, locale: ptBR })}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Processados</p>
                        <p className="font-medium">{lastSync.items_processed}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Erros</p>
                        <p className="font-medium">{lastSync.items_errored}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : modal === "pool_leads" ? (
              poolLeads.length === 0 ? (
                <div className="text-center py-8">
                  <CheckCircle className="h-10 w-10 text-success mx-auto mb-3" />
                  <p className="text-muted-foreground">Todos os leads estão atribuídos! 🎉</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">{poolLeads.length} leads aguardando distribuição</p>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      disabled={distributing}
                      onClick={async () => {
                        setDistributing(true);
                        try {
                          // Clear first_contact_at for pool leads so they can be picked up
                          const poolIds = poolLeads.map((l) => l.id);
                          if (poolIds.length > 0) {
                            await supabase.from("leads").update({ first_contact_at: null, updated_at: new Date().toISOString() }).in("id", poolIds).is("assigned_to", null);
                            // Clear old assignment history that might block redistribution
                            for (const id of poolIds) {
                              await supabase.from("lead_assignments").delete().eq("lead_id", id);
                            }
                          }
                          const { data, error } = await supabase.rpc("distribute_pool_leads");
                          if (error) throw error;
                          const result = data as any;
                          const dist = result?.distributed ?? 0;
                          const skippedRental = result?.skipped_rental ?? 0;
                          const skippedNoPhone = result?.skipped_no_phone ?? 0;
                          const failed = result?.failed ?? 0;
                          if (dist > 0) {
                            toast.success(`Distribuídos: ${dist} leads.`);
                          } else {
                            const reasons: string[] = [];
                            if (skippedRental > 0) reasons.push(`${skippedRental} de locação`);
                            if (skippedNoPhone > 0) reasons.push(`${skippedNoPhone} sem telefone`);
                            if (failed > 0) reasons.push(`${failed} sem corretor disponível`);
                            toast.info(reasons.length > 0 ? `Nenhum distribuído. Motivos: ${reasons.join(", ")}` : "Nenhum lead elegível para distribuição.");
                          }
                          await fetchAll();
                          // Refresh pool leads in modal
                          const { data: newPool } = await supabase
                            .from("leads")
                            .select("id, name, source, created_at")
                            .is("assigned_to", null)
                            .eq("status", "novo")
                            .order("created_at", { ascending: true });
                          setPoolLeads((newPool as any[]) ?? []);
                        } catch (err: any) {
                          toast.error("Erro ao redistribuir: " + err.message);
                        } finally {
                          setDistributing(false);
                        }
                      }}
                    >
                      {distributing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      Redistribuir Todos
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {poolLeads.map((lead) => (
                      <div key={lead.id} className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between">
                        <div>
                          <p className="font-medium text-sm">{lead.name}</p>
                          <p className="text-xs text-muted-foreground">Origem: {lead.source}</p>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(lead.created_at), { addSuffix: true, locale: ptBR })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : modal === "stuck_leads" ? (
              stuckLeads.length === 0 ? (
                <div className="text-center py-8">
                  <CheckCircle className="h-10 w-10 text-success mx-auto mb-3" />
                  <p className="text-muted-foreground">Nenhum lead travado! Todos dentro do fluxo normal. 🎉</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">
                      {stuckLeads.length} lead(s) atingiram o limite de 5 redistribuições e aguardam atribuição manual.
                    </p>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      disabled={distributing}
                      onClick={async () => {
                        setDistributing(true);
                        try {
                          const stuckIds = stuckLeads.map((l) => l.id);
                          // 1. Clear old assignments
                          for (const id of stuckIds) {
                            await supabase.from("lead_assignments").delete().eq("lead_id", id);
                            await supabase.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("lead_id", id).eq("status", "pending");
                            await supabase.from("leads").update({ assigned_to: null, status: "novo", first_contact_at: null, updated_at: new Date().toISOString() }).eq("id", id);
                          }
                          // 2. Distribute
                          const { data, error } = await supabase.rpc("distribute_pool_leads");
                          if (error) throw error;
                          const result = data as any;
                          toast.success(`Redistribuídos: ${result?.distributed ?? 0} leads travados.`);
                          await fetchAll();
                          // Refresh stuck leads
                          const { data: newStuck } = await supabase
                            .from("leads")
                            .select("id, name, phone, source, created_at, lead_assignments(id)")
                            .is("assigned_to", null)
                            .eq("status", "novo")
                            .order("created_at", { ascending: true });
                          const stuck = ((newStuck as any[]) ?? [])
                            .filter((l) => (l.lead_assignments?.length ?? 0) >= 6)
                            .map((l) => ({ ...l, assignment_count: l.lead_assignments?.length ?? 0 }));
                          setStuckLeads(stuck);
                        } catch (err: any) {
                          toast.error("Erro ao redistribuir: " + err.message);
                        } finally {
                          setDistributing(false);
                        }
                      }}
                    >
                      {distributing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      Redistribuir Todos
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {stuckLeads.map((lead) => (
                      <div key={lead.id} className="rounded-lg border bg-destructive/5 border-destructive/20 p-3 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <p className="font-medium text-sm">{lead.name}</p>
                          <Badge variant="destructive" className="text-[10px]">
                            {lead.assignment_count} atribuições
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Origem: {lead.source}</span>
                          <span>{formatDistanceToNow(new Date(lead.created_at), { addSuffix: true, locale: ptBR })}</span>
                        </div>
                        {lead.phone && (
                          <p className="text-xs text-muted-foreground">📞 {lead.phone}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : null}
          </div>

          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setModal(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
