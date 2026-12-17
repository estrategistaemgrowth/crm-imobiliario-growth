import { useState, useEffect } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, UserCheck, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface MarketingUser {
  id: string;
  name: string;
  email: string | null;
  role: string;
  task_count?: number;
}

interface AssigneeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cardTitle: string;
  fromStatus: string;
  toStatus: string;
  onConfirm: (assigneeId: string) => void;
}

export function AssigneeModal({
  open,
  onOpenChange,
  cardTitle,
  fromStatus,
  toStatus,
  onConfirm,
}: AssigneeModalProps) {
  const [users, setUsers] = useState<MarketingUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (open) {
      fetchMarketingUsers();
      setSelected(null);
    }
  }, [open]);

  async function fetchMarketingUsers() {
    setLoading(true);
    try {
      // Fetch marketing users from user_roles + profiles
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .in("role", ["marketing", "marketing_lead", "corretor", "admin"]);

      if (!roles || roles.length === 0) { setUsers([]); setLoading(false); return; }

      const userIds = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name, email")
        .in("id", userIds);

      // Fetch active task counts
      const { data: tasks } = await supabase
        .from("marketing_tasks")
        .select("assignee_id, status")
        .in("assignee_id", userIds)
        .eq("status", "pending");

      const taskCount: Record<string, number> = {};
      (tasks ?? []).forEach((t: any) => {
        if (t.assignee_id) taskCount[t.assignee_id] = (taskCount[t.assignee_id] ?? 0) + 1;
      });

      const roleMap: Record<string, string> = {};
      roles.forEach((r) => { roleMap[r.user_id] = r.role; });

      setUsers(
        (profiles ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          email: p.email,
          role: roleMap[p.id] ?? "marketing",
          task_count: taskCount[p.id] ?? 0,
        })).sort((a, b) => (a.task_count ?? 0) - (b.task_count ?? 0))
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm() {
    if (!selected) return;
    setConfirming(true);
    try {
      await onConfirm(selected);
      onOpenChange(false);
    } finally {
      setConfirming(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-primary" />
            Atribuir Responsável
          </DialogTitle>
        </DialogHeader>

        <div className="py-2 space-y-4">
          {/* Card info */}
          <div className="bg-muted/50 rounded-lg p-3">
            <p className="text-xs text-muted-foreground mb-1">Card sendo movido para {toStatus}:</p>
            <p className="text-sm font-medium line-clamp-2">{cardTitle}</p>
            <div className="flex items-center gap-1.5 mt-2 text-xs text-muted-foreground">
              <Badge variant="outline" className="text-xs">{fromStatus}</Badge>
              <ArrowRight className="h-3 w-3" />
              <Badge variant="secondary" className="text-xs bg-warning/10 text-warning border-warning/20">{toStatus}</Badge>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            Escolha o membro da equipe de marketing responsável por este card:
          </p>

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : users.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Nenhum usuário de marketing encontrado.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => setSelected(u.id)}
                  className={cn(
                    "w-full flex items-center gap-3 p-3 rounded-lg border transition-all text-left",
                    selected === u.id
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border hover:bg-muted/50"
                  )}
                >
                  <Avatar className="h-9 w-9 shrink-0">
                    <AvatarFallback className="bg-accent/20 text-accent-foreground text-xs font-semibold">
                      {u.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{u.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{u.email ?? ""}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge variant="outline" className={cn(
                      "text-xs capitalize",
                      u.role === "marketing_lead" ? "border-primary/40 text-primary" :
                      u.role === "admin" ? "border-destructive/40 text-destructive" :
                      u.role === "corretor" ? "border-warning/40 text-warning" : ""
                    )}>
                      {u.role === "marketing_lead" ? "Lead" : u.role === "admin" ? "Admin" : u.role === "corretor" ? "Corretor" : "Marketing"}
                    </Badge>
                    <span className={cn(
                      "text-xs",
                      (u.task_count ?? 0) > 5 ? "text-destructive" : "text-muted-foreground"
                    )}>
                      {u.task_count} tarefa{u.task_count !== 1 ? "s" : ""} pendente{u.task_count !== 1 ? "s" : ""}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleConfirm} disabled={!selected || confirming}>
            {confirming ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <UserCheck className="h-4 w-4 mr-2" />}
            Confirmar Atribuição
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
