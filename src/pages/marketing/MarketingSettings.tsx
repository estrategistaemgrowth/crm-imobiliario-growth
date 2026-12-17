import { useState, useEffect } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Loader2, Save, GripVertical, Eye, EyeOff, UserCheck,
  ArrowUp, ArrowDown, LayoutGrid, Lock,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface TaskPoints {
  CAPTURE: number; EDIT: number; DESIGN: number; COPY: number;
  APPROVAL: number; SCHEDULE: number; PUBLISH: number; OTHER: number;
}

interface BonusRules {
  on_time_publish_bonus: number;
  all_tasks_done_bonus: number;
}

interface PenaltyRules {
  late_penalty_per_day: number;
}

interface LevelEntry { level: number; label: string; min: number; }

export interface KanbanColumn {
  key: string;
  label: string;
  visible: boolean;
  requires_assignee: boolean;
  locked: boolean; // cannot be hidden/removed (e.g. BRIEFING, PUBLISHED)
  order: number;
}

const DEFAULT_COLUMNS: KanbanColumn[] = [
  { key: "BRIEFING",   label: "Briefing",    visible: true, requires_assignee: false, locked: true,  order: 0 },
  { key: "PRODUCTION", label: "Produção",    visible: true, requires_assignee: true,  locked: false, order: 1 },
  { key: "APPROVAL",   label: "Aprovação",   visible: true, requires_assignee: false, locked: false, order: 2 },
  { key: "SCHEDULED",  label: "Agendado",    visible: true, requires_assignee: false, locked: false, order: 3 },
  { key: "PUBLISHED",  label: "Publicado",   visible: true, requires_assignee: false, locked: true,  order: 4 },
  { key: "ARCHIVED",   label: "Arquivado",   visible: true, requires_assignee: false, locked: false, order: 5 },
];

const TASK_LABELS: Record<keyof TaskPoints, string> = {
  CAPTURE: "Captação", EDIT: "Edição", DESIGN: "Design",
  COPY: "Copy", APPROVAL: "Aprovação", SCHEDULE: "Agendamento",
  PUBLISH: "Publicação", OTHER: "Outro",
};

export default function MarketingSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [taskPoints, setTaskPoints] = useState<TaskPoints>({
    CAPTURE: 15, EDIT: 20, DESIGN: 18, COPY: 12, APPROVAL: 10, SCHEDULE: 8, PUBLISH: 25, OTHER: 5,
  });
  const [bonusRules, setBonusRules] = useState<BonusRules>({
    on_time_publish_bonus: 30, all_tasks_done_bonus: 20,
  });
  const [penaltyRules, setPenaltyRules] = useState<PenaltyRules>({
    late_penalty_per_day: -10,
  });
  const [levels, setLevels] = useState<LevelEntry[]>([
    { level: 1, label: "Iniciante", min: 0 },
    { level: 2, label: "Júnior", min: 250 },
    { level: 3, label: "Pleno", min: 800 },
    { level: 4, label: "Sênior", min: 2000 },
    { level: 5, label: "Expert", min: 5000 },
    { level: 6, label: "Master", min: 10000 },
  ]);
  const [columns, setColumns] = useState<KanbanColumn[]>(DEFAULT_COLUMNS);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  useEffect(() => { loadSettings(); }, []);

  async function loadSettings() {
    setLoading(true);
    try {
      const { data, error } = await supabase.from("marketing_settings").select("key, value");
      if (error) throw error;
      const map: Record<string, any> = {};
      (data ?? []).forEach((r: any) => { map[r.key] = r.value; });
      if (map.marketing_task_points) setTaskPoints(map.marketing_task_points);
      if (map.marketing_bonus_rules) setBonusRules(map.marketing_bonus_rules);
      if (map.marketing_penalty_rules) setPenaltyRules(map.marketing_penalty_rules);
      if (map.marketing_levels) setLevels(map.marketing_levels);
      if (map.marketing_kanban_columns) {
        // Merge saved with defaults to ensure new columns appear
        const saved: KanbanColumn[] = map.marketing_kanban_columns;
        const merged = DEFAULT_COLUMNS.map((def) => {
          const found = saved.find((s) => s.key === def.key);
          return found ? { ...def, ...found, locked: def.locked } : def;
        });
        // Sort by saved order
        merged.sort((a, b) => a.order - b.order);
        setColumns(merged);
      }
    } catch (err: any) {
      toast.error("Erro ao carregar: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveSettings(key: string, value: any) {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("marketing_settings")
        .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) throw error;
      toast.success("Configurações salvas!");
    } catch (err: any) {
      toast.error("Erro ao salvar: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  // ── Kanban column helpers ──
  function moveColumn(idx: number, dir: -1 | 1) {
    const next = idx + dir;
    if (next < 0 || next >= columns.length) return;
    setColumns((prev) => {
      const arr = [...prev];
      [arr[idx], arr[next]] = [arr[next], arr[idx]];
      return arr.map((c, i) => ({ ...c, order: i }));
    });
  }

  function updateColumn(idx: number, patch: Partial<KanbanColumn>) {
    setColumns((prev) => prev.map((c, i) => i === idx ? { ...c, ...patch } : c));
  }

  function handleDragStart(idx: number) { setDraggingIdx(idx); }
  function handleDragOver(e: React.DragEvent, idx: number) {
    e.preventDefault();
    setDragOverIdx(idx);
  }
  function handleDrop(targetIdx: number) {
    if (draggingIdx === null || draggingIdx === targetIdx) {
      setDraggingIdx(null); setDragOverIdx(null); return;
    }
    setColumns((prev) => {
      const arr = [...prev];
      const [moved] = arr.splice(draggingIdx, 1);
      arr.splice(targetIdx, 0, moved);
      return arr.map((c, i) => ({ ...c, order: i }));
    });
    setDraggingIdx(null); setDragOverIdx(null);
  }

  async function savePipeline() {
    await saveSettings("marketing_kanban_columns", columns.map((c, i) => ({ ...c, order: i })));
  }

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center p-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageHeader title="Configurações de Marketing" description="Gerencie a gamificação, pontuação e pipeline do time" />

      <Tabs defaultValue="pipeline">
        <TabsList className="mb-6">
          <TabsTrigger value="pipeline">Pipeline / Kanban</TabsTrigger>
          <TabsTrigger value="points">Pontuação</TabsTrigger>
          <TabsTrigger value="levels">Níveis</TabsTrigger>
          <TabsTrigger value="bonus">Bônus & Penalidades</TabsTrigger>
        </TabsList>

        {/* ── PIPELINE / KANBAN ── */}
        <TabsContent value="pipeline">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <LayoutGrid className="h-5 w-5 text-primary" />
                  Colunas do Kanban
                </CardTitle>
                <CardDescription>
                  Arraste para reordenar, renomeie as colunas, ative/desative visibilidade e defina se a coluna exige atribuição de responsável ao entrar nela.
                  Colunas com <Lock className="inline h-3 w-3 mx-0.5" /> não podem ser ocultadas.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {columns.map((col, idx) => (
                    <div
                      key={col.key}
                      draggable
                      onDragStart={() => handleDragStart(idx)}
                      onDragOver={(e) => handleDragOver(e, idx)}
                      onDragLeave={() => setDragOverIdx(null)}
                      onDrop={() => handleDrop(idx)}
                      onDragEnd={() => { setDraggingIdx(null); setDragOverIdx(null); }}
                      className={cn(
                        "flex items-center gap-3 p-3 rounded-lg border bg-card transition-all",
                        draggingIdx === idx && "opacity-40 scale-95",
                        dragOverIdx === idx && draggingIdx !== idx && "border-primary ring-1 ring-primary/30 bg-primary/5",
                        !col.visible && "opacity-60"
                      )}
                    >
                      {/* Drag handle */}
                      <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab shrink-0" />

                      {/* Order arrows */}
                      <div className="flex flex-col gap-0.5 shrink-0">
                        <button onClick={() => moveColumn(idx, -1)} disabled={idx === 0} className="text-muted-foreground hover:text-foreground disabled:opacity-20 transition-colors">
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button onClick={() => moveColumn(idx, 1)} disabled={idx === columns.length - 1} className="text-muted-foreground hover:text-foreground disabled:opacity-20 transition-colors">
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>

                      {/* Position badge */}
                      <span className="text-xs font-bold text-muted-foreground w-5 text-center shrink-0">{idx + 1}</span>

                      {/* Label input */}
                      <Input
                        value={col.label}
                        onChange={(e) => updateColumn(idx, { label: e.target.value })}
                        className="h-8 text-sm flex-1 min-w-[120px]"
                        placeholder="Nome da coluna"
                      />

                      {/* Key badge */}
                      <Badge variant="outline" className="text-xs shrink-0 font-mono">{col.key}</Badge>

                      {/* Requires assignee toggle */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <UserCheck className={cn("h-4 w-4", col.requires_assignee ? "text-primary" : "text-muted-foreground")} />
                        <Switch
                          checked={col.requires_assignee}
                          onCheckedChange={(v) => updateColumn(idx, { requires_assignee: v })}
                          className="scale-75"
                        />
                        <span className="text-xs text-muted-foreground hidden sm:inline">Exige responsável</span>
                      </div>

                      {/* Visibility toggle */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {col.locked ? (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Lock className="h-3.5 w-3.5" />
                          </div>
                        ) : (
                          <button
                            onClick={() => updateColumn(idx, { visible: !col.visible })}
                            className={cn(
                              "flex items-center gap-1 text-xs rounded px-2 py-1 border transition-colors",
                              col.visible
                                ? "border-success/30 text-success bg-success/5 hover:bg-success/10"
                                : "border-muted-foreground/30 text-muted-foreground hover:bg-muted/50"
                            )}
                          >
                            {col.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                            <span className="hidden sm:inline">{col.visible ? "Visível" : "Oculta"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex items-center gap-3 flex-wrap">
                  <Button className="gap-2" onClick={savePipeline} disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Salvar Pipeline
                  </Button>
                  <Button variant="outline" onClick={() => setColumns(DEFAULT_COLUMNS)} size="sm">
                    Restaurar padrão
                  </Button>
                </div>

                {/* Legend */}
                <div className="mt-4 p-3 rounded-lg bg-muted/40 border text-xs text-muted-foreground space-y-1">
                  <p><UserCheck className="inline h-3 w-3 mr-1" /><strong>Exige responsável:</strong> ao mover um card para esta coluna, o sistema pedirá para atribuir um responsável.</p>
                  <p><Eye className="inline h-3 w-3 mr-1" /><strong>Visível/Oculta:</strong> colunas ocultas não aparecem no Kanban mas os cards ainda existem no banco.</p>
                  <p><Lock className="inline h-3 w-3 mr-1" /><strong>Colunas fixas:</strong> Briefing e Publicado não podem ser ocultadas por serem essenciais ao fluxo.</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* PONTUAÇÃO */}
        <TabsContent value="points">
          <Card>
            <CardHeader>
              <CardTitle>Pontos por Tipo de Tarefa</CardTitle>
              <CardDescription>Define quantos pontos cada tipo de tarefa vale ao ser concluída.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {(Object.keys(TASK_LABELS) as (keyof TaskPoints)[]).map((key) => (
                  <div key={key} className="space-y-1.5">
                    <Label className="text-sm">{TASK_LABELS[key]}</Label>
                    <Input
                      type="number"
                      min={0}
                      value={taskPoints[key]}
                      onChange={(e) => setTaskPoints((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                    />
                  </div>
                ))}
              </div>
              <Button
                className="mt-6 gap-2"
                onClick={() => saveSettings("marketing_task_points", taskPoints)}
                disabled={saving}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar Pontuação
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* NÍVEIS */}
        <TabsContent value="levels">
          <Card>
            <CardHeader>
              <CardTitle>Faixas de Nível</CardTitle>
              <CardDescription>Configure os limiares mínimos de pontos para cada nível.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {levels.map((lv, i) => (
                  <div key={lv.level} className="flex items-center gap-4 p-3 rounded-lg border">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                      {lv.level}
                    </div>
                    <div className="flex-1 min-w-0">
                      <Input
                        value={lv.label}
                        onChange={(e) => setLevels((prev) =>
                          prev.map((l, j) => j === i ? { ...l, label: e.target.value } : l)
                        )}
                        placeholder="Nome do nível"
                        className="mb-1"
                      />
                    </div>
                    <div className="w-36">
                      <Label className="text-xs text-muted-foreground">Mín. pontos</Label>
                      <Input
                        type="number"
                        min={0}
                        value={lv.min}
                        onChange={(e) => setLevels((prev) =>
                          prev.map((l, j) => j === i ? { ...l, min: Number(e.target.value) } : l)
                        )}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <Button
                className="mt-6 gap-2"
                onClick={() => saveSettings("marketing_levels", levels)}
                disabled={saving}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar Níveis
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* BÔNUS & PENALIDADES */}
        <TabsContent value="bonus">
          <div className="grid md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-success">Bônus</CardTitle>
                <CardDescription>Pontos extras concedidos por publicação no prazo e conclusão de todas as tarefas.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Publicação no Prazo</Label>
                  <Input
                    type="number"
                    value={bonusRules.on_time_publish_bonus}
                    onChange={(e) => setBonusRules((b) => ({ ...b, on_time_publish_bonus: Number(e.target.value) }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Todas as Tarefas Concluídas</Label>
                  <Input
                    type="number"
                    value={bonusRules.all_tasks_done_bonus}
                    onChange={(e) => setBonusRules((b) => ({ ...b, all_tasks_done_bonus: Number(e.target.value) }))}
                  />
                </div>
                <Button
                  className="w-full gap-2"
                  onClick={() => saveSettings("marketing_bonus_rules", bonusRules)}
                  disabled={saving}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Salvar Bônus
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-destructive">Penalidades</CardTitle>
                <CardDescription>Pontos descontados por publicação fora do prazo. Use valores negativos.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Penalidade por Atraso</Label>
                  <Input
                    type="number"
                    value={penaltyRules.late_penalty_per_day}
                    onChange={(e) => setPenaltyRules((p) => ({ ...p, late_penalty_per_day: Number(e.target.value) }))}
                  />
                  <p className="text-xs text-muted-foreground">Valor negativo descontará pontos.</p>
                </div>
                <Button
                  className="w-full gap-2"
                  variant="destructive"
                  onClick={() => saveSettings("marketing_penalty_rules", penaltyRules)}
                  disabled={saving}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Salvar Penalidades
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </AppLayout>
  );
}
