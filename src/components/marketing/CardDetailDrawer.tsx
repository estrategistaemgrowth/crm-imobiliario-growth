import { useState, useEffect, useRef } from "react";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUpdateCardStatus } from "@/hooks/useMarketingCards";
import { toast } from "sonner";
import { formatDistanceToNow, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Loader2, Send, Upload, FileText, Image, Clock,
  CheckCircle2, Circle, Download, Plus, Link2, ExternalLink,
  Building2, Hash, User2, AlertCircle, Trash2,
} from "lucide-react";
import { PriorityBadge, StatusBadge, ChannelBadge, TASK_TYPE_CONFIG } from "./CardBadge";
import { cn } from "@/lib/utils";

interface MarketingCard {
  id: string;
  title: string;
  description?: string;
  type: string;
  priority: string;
  status: string;
  due_date?: string;
  channel: string;
  tags: string[];
  property_code?: string;
  requester_id: string;
  assignee_id?: string;
  lead_id?: string;
  created_at: string;
}

interface Task {
  id: string;
  title: string;
  task_type: string;
  status: string;
  assignee_id?: string;
  due_date?: string;
  completed_at?: string;
  assignee?: { name: string } | null;
}

interface Comment {
  id: string;
  user_id: string;
  message: string;
  created_at: string;
  profile?: { name: string };
}

interface Asset {
  id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  created_at: string;
  is_link?: boolean;
  thumbnailUrl?: string;
}

interface AuditEvent {
  id: string;
  action: string;
  metadata: any;
  created_at: string;
  user_id?: string;
}

interface CardDetailDrawerProps {
  card: MarketingCard | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdate?: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  MARKETING_REQUEST_CREATED: "Solicitação criada",
  MARKETING_TASK_COMPLETED: "Tarefa concluída",
  MARKETING_CARD_PUBLISHED: "Card publicado",
  CARD_STATUS_CHANGED: "Status alterado",
};

const ACTION_ICONS: Record<string, string> = {
  MARKETING_REQUEST_CREATED: "🆕",
  MARKETING_TASK_COMPLETED: "✅",
  MARKETING_CARD_PUBLISHED: "🚀",
  CARD_STATUS_CHANGED: "🔄",
};

function StatusActionButton({
  label, icon, className, variant, cardId, fromStatus, toStatus,
  successMsg, successType = "success", auditReason, userId, onUpdate,
}: {
  label: string;
  icon?: React.ReactNode;
  className?: string;
  variant?: "outline" | "default";
  cardId: string;
  fromStatus: string;
  toStatus: string;
  successMsg: string;
  successType?: "success" | "warning";
  auditReason?: string;
  userId: string;
  onUpdate?: () => void;
}) {
  const updateStatus = useUpdateCardStatus();

  const handleClick = async () => {
    updateStatus.mutate(
      { cardId, status: toStatus },
      {
        onSuccess: async () => {
          if (successType === "warning") {
            toast.warning(successMsg, { duration: 5000, icon: "🔄" });
          } else {
            toast.success(successMsg);
          }
          await supabase.from("audit_events").insert({
            user_id: userId,
            action: "CARD_STATUS_CHANGED",
            metadata: { card_id: cardId, from: fromStatus, to: toStatus, ...(auditReason ? { reason: auditReason } : {}) },
          });
          onUpdate?.();
        },
      }
    );
  };

  return (
    <Button
      size="sm"
      variant={variant}
      className={cn("gap-1.5 text-xs", className)}
      onClick={handleClick}
      disabled={updateStatus.isPending}
    >
      {updateStatus.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon}
      {label}
    </Button>
  );
}

export function CardDetailDrawer({ card, open, onOpenChange, onUpdate }: CardDetailDrawerProps) {
  const { user, isMarketing, isAdmin, isMarketingLead } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [togglingTask, setTogglingTask] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Task creation state
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskType, setNewTaskType] = useState("DESIGN");
  const [newTaskAssignee, setNewTaskAssignee] = useState<string>("none");
  const [creatingTask, setCreatingTask] = useState(false);
  const [marketingUsers, setMarketingUsers] = useState<{ id: string; name: string; role?: string }[]>([]);

  // Drive link state
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [driveLink, setDriveLink] = useState("");
  const [driveLinkName, setDriveLinkName] = useState("");
  const [savingLink, setSavingLink] = useState(false);

  const [deleting, setDeleting] = useState(false);

  // Property info edit state
  const [editingProperty, setEditingProperty] = useState(false);
  const [propertyCode, setPropertyCode] = useState(card?.property_code ?? "");
  const [savingProperty, setSavingProperty] = useState(false);

  // Card editing state
  const [editingCard, setEditingCard] = useState(false);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editType, setEditType] = useState("");
  const [editChannel, setEditChannel] = useState("");
  const [editPriority, setEditPriority] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editAssignee, setEditAssignee] = useState<string>("none");
  const [savingCard, setSavingCard] = useState(false);

  useEffect(() => {
    if (card && open) {
      setPropertyCode(card.property_code ?? "");
      setEditingCard(false);
      setSavedTitle(null);
      loadAll(card.id);
      fetchMarketingUsers();
    }
  }, [card, open]);

  function startEditingCard() {
    if (!card) return;
    setEditTitle(card.title);
    setEditDescription(card.description ?? "");
    setEditType(card.type);
    setEditChannel(card.channel);
    setEditPriority(card.priority);
    // Extract date portion directly to avoid timezone shift
    setEditDueDate(card.due_date ? card.due_date.slice(0, 10) : "");
    setEditAssignee(card.assignee_id ?? "none");
    setEditingCard(true);
  }

  async function saveCardEdits() {
    if (!card) return;
    setSavingCard(true);
    try {
      const updateData = {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        type: editType,
        channel: editChannel,
        priority: editPriority,
        due_date: editDueDate ? `${editDueDate}T12:00:00` : null,
        assignee_id: editAssignee && editAssignee !== "none" ? editAssignee : null,
      };
      const { error } = await supabase.from("marketing_cards").update(updateData).eq("id", card.id);
      if (error) throw error;
      setSavedTitle(editTitle.trim());
      toast.success("Card atualizado!");
      setEditingCard(false);
      onUpdate?.();
    } catch (err: any) {
      toast.error("Erro ao salvar: " + err.message);
    } finally {
      setSavingCard(false);
    }
  }

  async function fetchMarketingUsers() {
    const { data: roles } = await supabase.from("user_roles").select("user_id, role").in("role", ["marketing", "marketing_lead", "corretor", "admin"]);
    if (!roles) return;
    const ids = roles.map((r) => r.user_id);
    const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", ids);
    const roleMap: Record<string, string> = {};
    roles.forEach((r) => { roleMap[r.user_id] = r.role; });
    // Sort: marketing users first, then corretors
    const sorted = (profiles ?? []).sort((a, b) => {
      const aIsMkt = ["marketing", "marketing_lead"].includes(roleMap[a.id] ?? "");
      const bIsMkt = ["marketing", "marketing_lead"].includes(roleMap[b.id] ?? "");
      if (aIsMkt && !bIsMkt) return -1;
      if (!aIsMkt && bIsMkt) return 1;
      return a.name.localeCompare(b.name);
    });
    setMarketingUsers(sorted.map(p => ({ ...p, role: roleMap[p.id] })));
  }

  async function loadAll(cardId: string) {
    setLoading(true);
    try {
      const [tasksRes, commentsRes, assetsRes] = await Promise.all([
        supabase.from("marketing_tasks").select("*, assignee:profiles!marketing_tasks_assignee_id_fkey(name)").eq("card_id", cardId).order("created_at"),
        supabase.from("marketing_comments").select("*, profile:profiles(name)").eq("card_id", cardId).order("created_at"),
        supabase.from("marketing_assets").select("*").eq("card_id", cardId).order("created_at"),
      ]);
      setTasks((tasksRes.data ?? []) as Task[]);
      setComments((commentsRes.data ?? []) as Comment[]);
      
      // Generate thumbnails for image assets
      const rawAssets = (assetsRes.data ?? []) as Asset[];
      const assetsWithThumbs = await Promise.all(
        rawAssets.map(async (a) => {
          if (a.mime_type.startsWith("image/")) {
            const { data } = await supabase.storage.from("marketing").createSignedUrl(a.storage_path, 300);
            return { ...a, thumbnailUrl: data?.signedUrl ?? undefined };
          }
          return a;
        })
      );
      setAssets(assetsWithThumbs);
      setAuditEvents([]);
    } finally {
      setLoading(false);
    }
  }

  async function loadAuditEvents(cardId: string) {
    const { data } = await supabase.from("audit_events").select("id, action, metadata, created_at, user_id")
      .filter("metadata->>card_id", "eq", cardId)
      .order("created_at", { ascending: false })
      .limit(50);
    setAuditEvents((data ?? []) as AuditEvent[]);
  }

  async function toggleTask(taskId: string, currentStatus: string) {
    if (!isMarketing && !isAdmin && !isMarketingLead) return;
    setTogglingTask(taskId);
    try {
      const newStatus = currentStatus === "done" ? "pending" : "done";
      const { error } = await supabase
        .from("marketing_tasks")
        .update({ status: newStatus, ...(newStatus === "done" ? { completed_at: new Date().toISOString() } : { completed_at: null }) })
        .eq("id", taskId);
      if (error) throw error;
      setTasks((prev) =>
        prev.map((t) => t.id === taskId ? { ...t, status: newStatus } : t)
      );
      if (newStatus === "done") {
        toast.success("Tarefa concluída! 🎉");
        await supabase.from("audit_events").insert({
          user_id: user!.id,
          action: "MARKETING_TASK_COMPLETED",
          metadata: { card_id: card!.id, task_id: taskId },
        });
      }
      onUpdate?.();
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setTogglingTask(null);
    }
  }

  async function createTask() {
    if (!newTaskTitle.trim() || !card || !user) return;
    setCreatingTask(true);
    try {
      const { error } = await supabase.from("marketing_tasks").insert({
        card_id: card.id,
        title: newTaskTitle.trim(),
        task_type: newTaskType,
        status: "pending",
        ...(newTaskAssignee && newTaskAssignee !== "none" ? { assignee_id: newTaskAssignee } : {}),
      });
      if (error) throw error;
      toast.success("Tarefa criada!");
      setNewTaskTitle("");
      setNewTaskType("DESIGN");
      setNewTaskAssignee("none");
      setShowTaskForm(false);
      await loadAll(card.id);
      onUpdate?.();
    } catch (err: any) {
      toast.error("Erro ao criar tarefa: " + err.message);
    } finally {
      setCreatingTask(false);
    }
  }

  async function savePropertyCode() {
    if (!card) return;
    setSavingProperty(true);
    try {
      const { error } = await supabase
        .from("marketing_cards")
        .update({ property_code: propertyCode || null })
        .eq("id", card.id);
      if (error) throw error;
      toast.success("Código do imóvel salvo!");
      setEditingProperty(false);
      onUpdate?.();
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setSavingProperty(false);
    }
  }

  async function sendComment() {
    if (!newComment.trim() || !user || !card) return;
    setSendingComment(true);
    try {
      const { error } = await supabase.from("marketing_comments").insert({
        card_id: card.id,
        user_id: user.id,
        message: newComment.trim(),
      });
      if (error) throw error;
      setNewComment("");
      await loadAll(card.id);
    } catch (err: any) {
      toast.error("Erro ao enviar: " + err.message);
    } finally {
      setSendingComment(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user || !card) return;
    setUploading(true);
    try {
      const path = `${card.id}/${Date.now()}-${file.name}`;
      const { error: uploadError } = await supabase.storage
        .from("marketing")
        .upload(path, file);
      if (uploadError) throw uploadError;

      await supabase.from("marketing_assets").insert({
        card_id: card.id,
        storage_path: path,
        file_name: file.name,
        mime_type: file.type,
        uploaded_by: user.id,
      });
      toast.success("Arquivo enviado!");
      await loadAll(card.id);
    } catch (err: any) {
      toast.error("Erro no upload: " + err.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function saveDriveLink() {
    if (!driveLink.trim() || !user || !card) return;
    setSavingLink(true);
    try {
      const name = driveLinkName.trim() || "Link do Drive";
      // Store as a special "link" asset with storage_path = the URL
      await supabase.from("marketing_assets").insert({
        card_id: card.id,
        storage_path: driveLink.trim(),
        file_name: name,
        mime_type: "text/uri-list",
        uploaded_by: user.id,
      });
      toast.success("Link salvo!");
      setDriveLink("");
      setDriveLinkName("");
      setShowLinkForm(false);
      await loadAll(card.id);
    } catch (err: any) {
      toast.error("Erro ao salvar link: " + err.message);
    } finally {
      setSavingLink(false);
    }
  }

  async function openAsset(asset: Asset) {
    // If mime_type is uri-list it's a link
    if (asset.mime_type === "text/uri-list") {
      window.open(asset.storage_path, "_blank");
      return;
    }
    try {
      const { data } = await supabase.storage
        .from("marketing")
        .createSignedUrl(asset.storage_path, 60);
      if (data?.signedUrl) window.open(data.signedUrl, "_blank");
    } catch {
      toast.error("Erro ao abrir arquivo.");
    }
  }

  async function deleteCard() {
    if (!card) return;
    setDeleting(true);
    try {
      // Delete related data first (tasks, comments, assets)
      await Promise.all([
        supabase.from("marketing_tasks").delete().eq("card_id", card.id),
        supabase.from("marketing_comments").delete().eq("card_id", card.id),
        supabase.from("marketing_assets").delete().eq("card_id", card.id),
        supabase.from("marketing_score_events").delete().eq("card_id", card.id),
      ]);
      const { error } = await supabase.from("marketing_cards").delete().eq("id", card.id);
      if (error) throw error;
      toast.success("Card excluído com sucesso!");
      onOpenChange(false);
      onUpdate?.();
    } catch (err: any) {
      toast.error("Erro ao excluir: " + err.message);
    } finally {
      setDeleting(false);
    }
  }

  if (!card) return null;


  const doneTasks = tasks.filter((t) => t.status === "done").length;
  const isImage = (mime: string) => mime.startsWith("image/");
  const isLink = (mime: string) => mime === "text/uri-list";
  const canManage = isMarketing || isAdmin || isMarketingLead;
  const canEditCard = canManage || (user?.id === card.requester_id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto p-0">
        {/* Header */}
        <div className="sticky top-0 bg-card border-b z-10 px-6 py-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}>
          <SheetHeader>
              <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <SheetTitle className="text-lg leading-tight truncate">{savedTitle ?? card.title}</SheetTitle>
                  {canEditCard && (
                    <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={startEditingCard} title="Editar card">
                      <span className="text-sm">✏️</span>
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <StatusBadge status={card.status as any} />
                  <PriorityBadge priority={card.priority as any} />
                  <ChannelBadge channel={card.channel as any} />
                  {card.due_date && (() => {
                    const dueDate = new Date(card.due_date!);
                    dueDate.setHours(0, 0, 0, 0);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    const isOverdue = dueDate < today && card.status !== "PUBLISHED" && card.status !== "ARCHIVED";
                    const dueStr = card.due_date!.split("T")[0];
                    const [y, m, d] = dueStr.split("-");
                    return (
                      <Badge variant="outline" className={cn(
                        "text-xs",
                        isOverdue ? "text-destructive border-destructive/30" : "text-muted-foreground"
                      )}>
                        <Clock className="h-3 w-3 mr-1" />
                        {`${d}/${m}/${y}`}
                      </Badge>
                    );
                  })()}
                </div>
              </div>
              {(isAdmin || isMarketingLead) && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="icon" className="shrink-0 text-destructive hover:text-destructive hover:bg-destructive/10">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Excluir card</AlertDialogTitle>
                      <AlertDialogDescription>
                        Tem certeza que deseja excluir "<strong>{card.title}</strong>"? Todas as tarefas, comentários e arquivos serão removidos permanentemente.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={deleteCard}
                        disabled={deleting}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        {deleting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                        Excluir
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </SheetHeader>
        </div>

        {/* Action buttons bar */}
        {canManage && !loading && (
          <div className="px-6 py-3 border-b flex flex-wrap gap-2 bg-muted/20">
            {/* Briefing → Produção */}
            {card.status === "BRIEFING" && (
              <StatusActionButton
                label="Enviar p/ Produção"
                icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                className="border-warning/30 text-warning hover:bg-warning/10"
                variant="outline"
                cardId={card.id}
                fromStatus="BRIEFING"
                toStatus="PRODUCTION"
                successMsg="Enviado para produção!"
                userId={user!.id}
                onUpdate={onUpdate}
              />
            )}
            {/* Produção → Aguardando Aprovação */}
            {card.status === "PRODUCTION" && (
              <StatusActionButton
                label="Enviar p/ Aprovação"
                icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                className="border-purple-300 text-purple-700 hover:bg-purple-50 dark:border-purple-700 dark:text-purple-300 dark:hover:bg-purple-950/30"
                variant="outline"
                cardId={card.id}
                fromStatus="PRODUCTION"
                toStatus="APPROVAL"
                successMsg="Enviado para aprovação!"
                userId={user!.id}
                onUpdate={onUpdate}
              />
            )}
            {/* Aguardando Aprovação → Aprovar ou Reprovar */}
            {card.status === "APPROVAL" && (
              <>
                <StatusActionButton
                  label="Aprovar"
                  icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                  className="bg-success text-success-foreground hover:bg-success/90"
                  cardId={card.id}
                  fromStatus="APPROVAL"
                  toStatus="SCHEDULED"
                  successMsg="Card aprovado! ✅"
                  userId={user!.id}
                  onUpdate={onUpdate}
                />
                <StatusActionButton
                  label="Reprovar"
                  icon={<AlertCircle className="h-3.5 w-3.5" />}
                  className="border-destructive/30 text-destructive hover:bg-destructive/10"
                  variant="outline"
                  cardId={card.id}
                  fromStatus="APPROVAL"
                  toStatus="PRODUCTION"
                  successMsg="Card reprovado e devolvido para Produção para alterações."
                  successType="warning"
                  auditReason="rejected"
                  userId={user!.id}
                  onUpdate={onUpdate}
                />
              </>
            )}
            {card.status === "SCHEDULED" && (
              <>
                <StatusActionButton
                  label="🚀 Publicar"
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                  cardId={card.id}
                  fromStatus="SCHEDULED"
                  toStatus="PUBLISHED"
                  successMsg="Card publicado! 🚀"
                  userId={user!.id}
                  onUpdate={onUpdate}
                />
                <StatusActionButton
                  label="Ação Interna"
                  variant="outline"
                  className="border-pink-300 text-pink-700 hover:bg-pink-50 dark:border-pink-700 dark:text-pink-300 dark:hover:bg-pink-950/30"
                  cardId={card.id}
                  fromStatus="SCHEDULED"
                  toStatus="INTERNAL_ACTION"
                  successMsg="Card movido para Ação Interna"
                  userId={user!.id}
                  onUpdate={onUpdate}
                />
                <StatusActionButton
                  label="↩ Retornar p/ Produção"
                  variant="outline"
                  className="border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950/30"
                  cardId={card.id}
                  fromStatus="SCHEDULED"
                  toStatus="PRODUCTION"
                  successMsg="Card retornado para Produção"
                  successType="warning"
                  auditReason="returned_to_production"
                  userId={user!.id}
                  onUpdate={onUpdate}
                />
              </>
            )}
            {card.status === "PUBLISHED" && (
              <>
                <StatusActionButton
                  label="📦 Arquivar"
                  variant="outline"
                  cardId={card.id}
                  fromStatus="PUBLISHED"
                  toStatus="ARCHIVED"
                  successMsg="Card arquivado!"
                  userId={user!.id}
                  onUpdate={onUpdate}
                />
                <StatusActionButton
                  label="Ação Interna"
                  variant="outline"
                  className="border-pink-300 text-pink-700 hover:bg-pink-50 dark:border-pink-700 dark:text-pink-300 dark:hover:bg-pink-950/30"
                  cardId={card.id}
                  fromStatus="PUBLISHED"
                  toStatus="INTERNAL_ACTION"
                  successMsg="Card movido para Ação Interna"
                  userId={user!.id}
                  onUpdate={onUpdate}
                />
              </>
            )}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center p-12">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <Tabs defaultValue="briefing" className="flex-1" onValueChange={(v) => {
              if (v === "timeline" && auditEvents.length === 0 && card) {
                loadAuditEvents(card.id);
              }
            }}>
            <div className="px-6 pt-4 border-b">
              <TabsList className="w-full">
                <TabsTrigger value="briefing" className="flex-1">Briefing</TabsTrigger>
                <TabsTrigger value="tasks" className="flex-1">
                  Tarefas {tasks.length > 0 && <Badge variant="secondary" className="ml-1 text-xs">{doneTasks}/{tasks.length}</Badge>}
                </TabsTrigger>
                <TabsTrigger value="comments" className="flex-1">
                  Comentários {comments.length > 0 && <Badge variant="secondary" className="ml-1 text-xs">{comments.length}</Badge>}
                </TabsTrigger>
                <TabsTrigger value="assets" className="flex-1">
                  Arquivos {assets.length > 0 && <Badge variant="secondary" className="ml-1 text-xs">{assets.length}</Badge>}
                </TabsTrigger>
                <TabsTrigger value="timeline" className="flex-1">Timeline</TabsTrigger>
              </TabsList>
            </div>

            {/* BRIEFING */}
            <TabsContent value="briefing" className="px-6 py-4 space-y-5">
              {/* Edit / View toggle */}
              {canEditCard && !editingCard && (
                <div className="flex justify-end">
                  <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={startEditingCard}>
                    ✏️ Editar Card
                  </Button>
                </div>
              )}

              {editingCard ? (
                <div className="space-y-4 p-4 rounded-lg border bg-muted/30">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Título</Label>
                    <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} className="h-9 text-sm" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Descrição / Briefing</Label>
                    <Textarea value={editDescription} onChange={e => setEditDescription(e.target.value)} rows={4} className="text-sm" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Tipo</Label>
                      <Select value={editType} onValueChange={setEditType}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="CREATIVE">Criativo</SelectItem>
                          <SelectItem value="VIDEO">Vídeo</SelectItem>
                          <SelectItem value="PHOTO">Foto</SelectItem>
                          <SelectItem value="COPY">Copy</SelectItem>
                          <SelectItem value="CAMPAIGN">Campanha</SelectItem>
                          <SelectItem value="OTHER">Outro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Canal</Label>
                      <Select value={editChannel} onValueChange={setEditChannel}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="INSTAGRAM">📸 Instagram</SelectItem>
                          <SelectItem value="TIKTOK">🎵 TikTok</SelectItem>
                          <SelectItem value="YOUTUBE">▶️ YouTube</SelectItem>
                          <SelectItem value="SITE">🌐 Site</SelectItem>
                          <SelectItem value="PORTAIS">🏠 Portais</SelectItem>
                          <SelectItem value="OTHER">📢 Outro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Prioridade</Label>
                      <Select value={editPriority} onValueChange={setEditPriority}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="LOW">🟢 Baixa</SelectItem>
                          <SelectItem value="MEDIUM">🟡 Média</SelectItem>
                          <SelectItem value="HIGH">🔴 Alta</SelectItem>
                          <SelectItem value="URGENT">🚨 Urgente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Prazo</Label>
                      <Input type="date" value={editDueDate} onChange={e => setEditDueDate(e.target.value)} className="h-9 text-sm" />
                    </div>
                    <div className="space-y-1.5 col-span-2">
                      <Label className="text-xs">Responsável do Card</Label>
                      <Select value={editAssignee} onValueChange={setEditAssignee}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Sem responsável" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sem responsável</SelectItem>
                          {marketingUsers.map((u) => (
                            <SelectItem key={u.id} value={u.id}>{u.name}{u.role === "corretor" ? " (Corretor)" : ""}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button size="sm" onClick={saveCardEdits} disabled={savingCard || !editTitle.trim()} className="h-9">
                      {savingCard ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                      Salvar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingCard(false)} className="h-9">
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {card.description && (
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Briefing</Label>
                      <p className="mt-1 text-sm whitespace-pre-wrap">{card.description}</p>
                    </div>
                  )}

                  {/* Property info section */}
                  <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <Label className="text-xs text-muted-foreground uppercase tracking-wider">Informações do Imóvel</Label>
                      </div>
                      {canManage && !editingProperty && (
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setEditingProperty(true)}>
                          Editar
                        </Button>
                      )}
                    </div>
                    {editingProperty ? (
                      <div className="flex gap-2">
                        <Input
                          placeholder="Código do imóvel (ex: AP0042)"
                          value={propertyCode}
                          onChange={(e) => setPropertyCode(e.target.value)}
                          className="h-8 text-sm"
                        />
                        <Button size="sm" onClick={savePropertyCode} disabled={savingProperty} className="h-8 shrink-0">
                          {savingProperty ? <Loader2 className="h-3 w-3 animate-spin" /> : "Salvar"}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => { setEditingProperty(false); setPropertyCode(card.property_code ?? ""); }} className="h-8 shrink-0">
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Hash className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="text-sm font-medium">{card.property_code || <span className="text-muted-foreground">Não informado</span>}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Tipo</Label>
                      <p className="mt-1 text-sm font-medium">{card.type}</p>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Canal</Label>
                      <p className="mt-1 text-sm font-medium">{card.channel}</p>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Criado em</Label>
                      <p className="mt-1 text-sm">{format(new Date(card.created_at), "dd/MM/yyyy HH:mm")}</p>
                    </div>
                    {card.due_date && (
                      <div>
                        <Label className="text-xs text-muted-foreground uppercase tracking-wider">Prazo</Label>
                        <p className="mt-1 text-sm">{card.due_date.slice(0, 10).split("-").reverse().join("/")}</p>
                      </div>
                    )}
                  </div>

                  {/* Card assignee */}
                  <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <User2 className="h-4 w-4 text-muted-foreground" />
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Responsável do Card</Label>
                    </div>
                    {canManage ? (
                      <Select
                        value={card.assignee_id ?? "none"}
                        onValueChange={async (val) => {
                          const assigneeId = val === "none" ? null : val;
                          const { error } = await supabase.from("marketing_cards").update({ assignee_id: assigneeId }).eq("id", card.id);
                          if (error) { toast.error("Erro ao atualizar responsável: " + error.message); console.error("[assignee-update]", error); return; }
                          // Update local card reference so UI reflects immediately
                          (card as any).assignee_id = assigneeId;
                          toast.success("Responsável atualizado!");
                          onUpdate?.();
                        }}
                      >
                        <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Sem responsável" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sem responsável</SelectItem>
                          {marketingUsers.map((u) => (
                            <SelectItem key={u.id} value={u.id}>{u.name}{u.role === "corretor" ? " (Corretor)" : ""}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="text-sm font-medium">
                        {marketingUsers.find(u => u.id === card.assignee_id)?.name || <span className="text-muted-foreground">Não atribuído</span>}
                      </p>
                    )}
                  </div>

                  {card.tags && card.tags.length > 0 && (
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Tags</Label>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {card.tags.map((tag) => (
                          <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </TabsContent>

            {/* TASKS */}
            <TabsContent value="tasks" className="px-6 py-4">
              {/* Progress bar */}
              {tasks.length > 0 && (
                <div className="mb-4 p-3 rounded-lg bg-muted/30 border space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{doneTasks}/{tasks.length} concluídas</span>
                    <span className="text-muted-foreground">{Math.round((doneTasks / tasks.length) * 100)}%</span>
                  </div>
                  <Progress
                    value={Math.round((doneTasks / tasks.length) * 100)}
                    size="sm"
                    variant={doneTasks === tasks.length ? "success" : "default"}
                  />
                </div>
              )}
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium text-muted-foreground">
                  {tasks.length === 0 ? "Nenhuma tarefa" : `${tasks.filter(t => t.status !== "done").length} pendente${tasks.filter(t => t.status !== "done").length !== 1 ? "s" : ""}`}
                </p>
                {canManage && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowTaskForm(!showTaskForm)}
                    className="h-8 text-xs gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nova Tarefa
                  </Button>
                )}
              </div>

              {/* New task form */}
              {showTaskForm && (
                <div className="mb-4 p-4 rounded-lg border bg-muted/30 space-y-3">
                  <Input
                    placeholder="Título da tarefa..."
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    className="h-9 text-sm"
                    onKeyDown={(e) => e.key === "Enter" && createTask()}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Select value={newTaskType} onValueChange={setNewTaskType}>
                      <SelectTrigger className="h-9 text-sm flex-1">
                        <SelectValue placeholder="Tipo" />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(TASK_TYPE_CONFIG).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {canManage && marketingUsers.length > 0 && (
                    <Select value={newTaskAssignee} onValueChange={setNewTaskAssignee}>
                      <SelectTrigger className="h-9 text-sm w-full">
                        <SelectValue placeholder="Responsável (opcional)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sem responsável</SelectItem>
                        {marketingUsers.map((u) => (
                          <SelectItem key={u.id} value={u.id}>{u.name}{u.role === "corretor" ? " (Corretor)" : ""}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <div className="flex gap-2">
                    <Button size="sm" onClick={createTask} disabled={creatingTask || !newTaskTitle.trim()} className="h-9 shrink-0">
                      {creatingTask ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Criar"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setShowTaskForm(false); setNewTaskTitle(""); setNewTaskAssignee("none"); }} className="h-9 shrink-0">
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {tasks.length === 0 ? (
                  <div className="text-center py-8">
                    <CheckCircle2 className="h-10 w-10 mx-auto text-muted-foreground/30 mb-2" />
                    <p className="text-sm text-muted-foreground">Nenhuma tarefa criada.</p>
                    {canManage && (
                      <Button variant="outline" size="sm" className="mt-3 gap-1" onClick={() => setShowTaskForm(true)}>
                        <Plus className="h-3.5 w-3.5" /> Criar primeira tarefa
                      </Button>
                    )}
                  </div>
                ) : (
                  tasks.map((task) => (
                    <div
                      key={task.id}
                      className={cn(
                        "flex items-center gap-3 p-3 rounded-lg border transition-colors",
                        task.status === "done" ? "bg-success/5 border-success/20" : "bg-card border-border"
                      )}
                    >
                      <button
                        onClick={() => toggleTask(task.id, task.status)}
                        disabled={!!togglingTask || !canManage}
                        className="shrink-0"
                      >
                        {togglingTask === task.id ? (
                          <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        ) : task.status === "done" ? (
                          <CheckCircle2 className="h-5 w-5 text-success" />
                        ) : (
                          <Circle className="h-5 w-5 text-muted-foreground hover:text-primary transition-colors" />
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className={cn(
                          "text-sm font-medium",
                          task.status === "done" && "line-through text-muted-foreground"
                        )}>
                          {task.title}
                        </p>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs text-muted-foreground">
                            {TASK_TYPE_CONFIG[task.task_type as keyof typeof TASK_TYPE_CONFIG]?.label ?? task.task_type}
                            {task.completed_at && ` · ${format(new Date(task.completed_at), "dd/MM HH:mm")}`}
                          </p>
                          {canManage ? (
                            <Select
                              value={task.assignee_id ?? "none"}
                              onValueChange={async (val) => {
                                const assigneeId = val === "none" ? null : val;
                                const { error } = await supabase.from("marketing_tasks").update({ assignee_id: assigneeId }).eq("id", task.id);
                                if (error) { toast.error("Erro ao atualizar responsável da tarefa"); return; }
                                setTasks(prev => prev.map(t => t.id === task.id ? { ...t, assignee_id: assigneeId ?? undefined, assignee: assigneeId ? { name: marketingUsers.find(u => u.id === assigneeId)?.name ?? "" } : null } : t));
                                toast.success("Responsável da tarefa atualizado!");
                              }}
                            >
                              <SelectTrigger className="h-6 text-xs w-auto min-w-[100px] gap-1 border-dashed">
                                <User2 className="h-3 w-3 shrink-0" />
                                <SelectValue placeholder="Atribuir" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">Sem responsável</SelectItem>
                                {marketingUsers.map((u) => (
                                  <SelectItem key={u.id} value={u.id}>{u.name}{u.role === "corretor" ? " (Corretor)" : ""}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (task as any).assignee?.name ? (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              <User2 className="h-3 w-3" />
                              {(task as any).assignee.name}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <Badge variant="outline" className={cn("text-xs shrink-0", task.status === "done" ? "border-success/30 text-success" : "")}>
                        {task.status === "done" ? "Concluída" : "Pendente"}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </TabsContent>

            {/* COMMENTS */}
            <TabsContent value="comments" className="px-6 py-4">
              <div className="space-y-3 mb-4">
                {comments.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">Nenhum comentário ainda.</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="flex gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-semibold shrink-0">
                        {(c.profile?.name ?? "?").slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-medium">{c.profile?.name ?? "Usuário"}</span>
                          <span className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(c.created_at), { addSuffix: true, locale: ptBR })}
                          </span>
                        </div>
                        <p className="text-sm mt-0.5 whitespace-pre-wrap">{c.message}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <Textarea
                  placeholder="Escreva um comentário..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  className="min-h-[60px] resize-none"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendComment();
                  }}
                />
                <Button
                  size="icon"
                  onClick={sendComment}
                  disabled={sendingComment || !newComment.trim()}
                  className="shrink-0 self-end"
                >
                  {sendingComment ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </div>
            </TabsContent>

            {/* ASSETS */}
            <TabsContent value="assets" className="px-6 py-4">
              <div className="flex justify-end gap-2 mb-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowLinkForm(!showLinkForm)}
                  disabled={!canManage}
                  className="gap-1"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Link do Drive
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || !canManage}
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />}
                  Enviar arquivo
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept="image/*,video/*,application/pdf,.zip"
                  onChange={handleFileUpload}
                />
              </div>

              {/* Drive link form */}
              {showLinkForm && (
                <div className="mb-4 p-4 rounded-lg border bg-muted/30 space-y-2">
                  <Input
                    placeholder="Nome do link (ex: Pasta Drive - Lançamento)"
                    value={driveLinkName}
                    onChange={(e) => setDriveLinkName(e.target.value)}
                    className="h-9 text-sm"
                  />
                  <Input
                    placeholder="URL (https://drive.google.com/...)"
                    value={driveLink}
                    onChange={(e) => setDriveLink(e.target.value)}
                    className="h-9 text-sm"
                  />
                  <div className="flex gap-2 justify-end">
                    <Button size="sm" variant="ghost" onClick={() => { setShowLinkForm(false); setDriveLink(""); setDriveLinkName(""); }}>
                      Cancelar
                    </Button>
                    <Button size="sm" onClick={saveDriveLink} disabled={savingLink || !driveLink.trim()} className="gap-1">
                      {savingLink ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                      Salvar link
                    </Button>
                  </div>
                </div>
              )}

              {assets.length === 0 ? (
                <div className="text-center py-8">
                  <Upload className="h-10 w-10 mx-auto text-muted-foreground/40 mb-2" />
                  <p className="text-sm text-muted-foreground">Nenhum arquivo ou link adicionado.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {assets.map((asset) => (
                    <button
                      key={asset.id}
                      onClick={() => openAsset(asset)}
                      className="flex flex-col rounded-lg border hover:bg-muted/50 transition-colors text-left overflow-hidden"
                    >
                      {/* Image thumbnail */}
                      {isImage(asset.mime_type) && asset.thumbnailUrl ? (
                        <div className="w-full aspect-video bg-muted/30 overflow-hidden">
                          <img
                            src={asset.thumbnailUrl}
                            alt={asset.file_name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </div>
                      ) : null}
                      <div className="flex items-center gap-2 p-3">
                        {isLink(asset.mime_type) ? (
                          <ExternalLink className="h-5 w-5 text-blue-500 shrink-0" />
                        ) : isImage(asset.mime_type) ? (
                          <Image className="h-5 w-5 text-primary shrink-0" />
                        ) : (
                          <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium truncate">{asset.file_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {isLink(asset.mime_type) ? "Link externo" : format(new Date(asset.created_at), "dd/MM/yyyy")}
                          </p>
                        </div>
                        {isLink(asset.mime_type) ? (
                          <ExternalLink className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        ) : (
                          <Download className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* TIMELINE */}
            <TabsContent value="timeline" className="px-6 py-4">
              {auditEvents.length === 0 ? (
                <div className="text-center py-8">
                  <AlertCircle className="h-10 w-10 mx-auto text-muted-foreground/30 mb-2" />
                  <p className="text-sm text-muted-foreground">Nenhum evento registrado ainda.</p>
                </div>
              ) : (
                <div className="relative space-y-0">
                  <div className="absolute left-[7px] top-2 bottom-2 w-px bg-border" />
                  {auditEvents.map((evt) => (
                    <div key={evt.id} className="flex gap-4 pb-4 relative">
                      <div className="w-4 h-4 rounded-full bg-primary mt-0.5 shrink-0 z-10 flex items-center justify-center ring-2 ring-background">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary-foreground" />
                      </div>
                      <div className="flex-1 pb-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium">
                              {ACTION_ICONS[evt.action] ?? "📌"} {ACTION_LABELS[evt.action] ?? evt.action}
                            </p>
                            {evt.metadata?.from && evt.metadata?.to && (
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {evt.metadata.from} → {evt.metadata.to}
                              </p>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground whitespace-nowrap shrink-0">
                            {formatDistanceToNow(new Date(evt.created_at), { addSuffix: true, locale: ptBR })}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </SheetContent>
    </Sheet>
  );
}
