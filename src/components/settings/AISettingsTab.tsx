import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Bot,
  Save,
  Loader2,
  Upload,
  Trash2,
  FileText,
  Sparkles,
  MessageSquareText,
  ShieldCheck,
  Cpu,
  Eye,
  EyeOff,
  CheckCircle,
  AlertTriangle,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

interface AISetting {
  id: string;
  key: string;
  value: string;
  updated_at: string;
}

interface KnowledgeDoc {
  id: string;
  file_name: string;
  storage_path: string;
  created_at: string;
}

const AI_PROVIDERS = [
  {
    value: "lovable",
    label: "Lovable AI (Padrão)",
    description: "Gemini integrado, sem necessidade de API key",
    models: [
      { value: "google/gemini-3-flash-preview", label: "Gemini 3 Flash (Rápido)" },
      { value: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash (Equilibrado)" },
      { value: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro (Avançado)" },
      { value: "openai/gpt-5-mini", label: "GPT-5 Mini" },
      { value: "openai/gpt-5", label: "GPT-5 (Premium)" },
    ],
  },
  {
    value: "openai",
    label: "OpenAI (GPT)",
    description: "Use sua própria API key da OpenAI",
    models: [
      { value: "gpt-4o-mini", label: "GPT-4o Mini (Econômico)" },
      { value: "gpt-4o", label: "GPT-4o (Recomendado)" },
      { value: "gpt-4-turbo", label: "GPT-4 Turbo" },
      { value: "gpt-3.5-turbo", label: "GPT-3.5 Turbo (Barato)" },
    ],
  },
  {
    value: "google",
    label: "Google Gemini",
    description: "Use sua própria API key do Google AI",
    models: [
      { value: "gemini-2.5-flash-preview-05-20", label: "Gemini 2.5 Flash" },
      { value: "gemini-2.5-pro-preview-05-06", label: "Gemini 2.5 Pro" },
      { value: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
    ],
  },
  {
    value: "anthropic",
    label: "Anthropic (Claude)",
    description: "Use sua própria API key da Anthropic",
    models: [
      { value: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 (Recomendado)" },
      { value: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku (Rápido)" },
      { value: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet" },
    ],
  },
];

export function AISettingsTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [systemPrompt, setSystemPrompt] = useState("");
  const [tone, setTone] = useState("");
  const [rules, setRules] = useState("");
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);

  // AI Provider settings
  const [provider, setProvider] = useState("lovable");
  const [model, setModel] = useState("google/gemini-3-flash-preview");
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<"idle" | "success" | "error">("idle");

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchAll();
  }, []);

  const currentProvider = AI_PROVIDERS.find((p) => p.value === provider);

  async function fetchAll() {
    setLoading(true);
    try {
      const [settingsRes, docsRes] = await Promise.all([
        supabase.from("ai_settings").select("*"),
        supabase.from("ai_knowledge_docs").select("id, file_name, storage_path, created_at").order("created_at", { ascending: false }),
      ]);

      const settings = (settingsRes.data ?? []) as AISetting[];
      setSystemPrompt(settings.find((s) => s.key === "system_prompt")?.value ?? "");
      setTone(settings.find((s) => s.key === "tone")?.value ?? "");
      setRules(settings.find((s) => s.key === "rules")?.value ?? "");
      setProvider(settings.find((s) => s.key === "ai_provider")?.value ?? "lovable");
      setModel(settings.find((s) => s.key === "ai_model")?.value ?? "google/gemini-3-flash-preview");
      setApiKey(settings.find((s) => s.key === "ai_api_key")?.value ?? "");
      setDocs((docsRes.data ?? []) as KnowledgeDoc[]);
    } finally {
      setLoading(false);
    }
  }

  function handleProviderChange(newProvider: string) {
    setProvider(newProvider);
    setConnectionStatus("idle");
    const providerDef = AI_PROVIDERS.find((p) => p.value === newProvider);
    if (providerDef?.models?.[0]) {
      setModel(providerDef.models[0].value);
    }
    if (newProvider === "lovable") {
      setApiKey("");
    }
  }

  async function handleTestConnection() {
    if (provider === "lovable") {
      setConnectionStatus("success");
      toast.success("Lovable AI está funcionando!");
      return;
    }

    if (!apiKey.trim()) {
      toast.error("Informe a API key antes de testar.");
      return;
    }

    setTestingConnection(true);
    setConnectionStatus("idle");
    try {
      // Test via edge function
      const { error } = await supabase.functions.invoke("ai-property-advisor", {
        body: {
          messages: [{ role: "user", content: "Responda apenas: OK" }],
          lead: null,
          test_provider: provider,
          test_model: model,
          test_api_key: apiKey,
        },
      });

      if (error) throw error;
      setConnectionStatus("success");
      toast.success("Conexão com a IA testada com sucesso!");
    } catch (err: any) {
      setConnectionStatus("error");
      toast.error("Falha na conexão: " + (err.message || "Verifique sua API key"));
    } finally {
      setTestingConnection(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const updates = [
        { key: "system_prompt", value: systemPrompt },
        { key: "tone", value: tone },
        { key: "rules", value: rules },
        { key: "ai_provider", value: provider },
        { key: "ai_model", value: model },
        { key: "ai_api_key", value: provider === "lovable" ? "" : apiKey },
      ];

      for (const u of updates) {
        // Try update first, then upsert
        const { data: existing } = await supabase
          .from("ai_settings")
          .select("id")
          .eq("key", u.key)
          .maybeSingle();

        if (existing) {
          const { error } = await supabase
            .from("ai_settings")
            .update({ value: u.value, updated_at: new Date().toISOString() })
            .eq("key", u.key);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from("ai_settings")
            .insert({ key: u.key, value: u.value });
          if (error) throw error;
        }
      }

      toast.success("Configurações da IA salvas com sucesso!");
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
      toast.error("O arquivo deve ter no máximo 10MB.");
      return;
    }

    const allowed = [
      "application/pdf",
      "text/plain",
      "text/markdown",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    if (!allowed.includes(file.type) && !file.name.endsWith(".md") && !file.name.endsWith(".txt")) {
      toast.error("Formato não suportado. Use PDF, TXT, MD ou DOCX.");
      return;
    }

    setUploading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sessão expirada");

      const ext = file.name.split(".").pop();
      const storagePath = `${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("ai-knowledge")
        .upload(storagePath, file);
      if (uploadError) throw uploadError;

      const { error: dbError } = await supabase
        .from("ai_knowledge_docs")
        .insert({
          file_name: file.name,
          storage_path: storagePath,
          uploaded_by: session.user.id,
        });
      if (dbError) throw dbError;

      toast.success(`"${file.name}" enviado com sucesso!`);
      fetchAll();
    } catch (err: any) {
      toast.error(err.message || "Erro ao enviar arquivo");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleDeleteDoc(doc: KnowledgeDoc) {
    try {
      await supabase.storage.from("ai-knowledge").remove([doc.storage_path]);
      await supabase.from("ai_knowledge_docs").delete().eq("id", doc.id);
      toast.success(`"${doc.file_name}" removido.`);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (err: any) {
      toast.error(err.message || "Erro ao remover");
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-3xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <Bot className="h-5 w-5 text-primary" />
            Configurações da IA
          </h2>
          <p className="text-sm text-muted-foreground">
            Personalize o comportamento, tom de voz e conhecimento do assistente de imóveis.
          </p>
        </div>
        <Button onClick={handleSave} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Salvar
        </Button>
      </div>

      {/* AI Provider Selection */}
      <section className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-primary" />
          <Label className="font-semibold">Provedor de IA</Label>
        </div>
        <p className="text-xs text-muted-foreground">
          Escolha qual provedor de inteligência artificial será usado para análise de leads e o Pulse IA.
        </p>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {AI_PROVIDERS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => handleProviderChange(p.value)}
              className={`rounded-lg border-2 p-3 text-left transition-all ${
                provider === p.value
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50"
              }`}
            >
              <p className="text-sm font-semibold">{p.label}</p>
              <p className="text-xs text-muted-foreground mt-1">{p.description}</p>
            </button>
          ))}
        </div>

        {/* Model selection */}
        <div className="space-y-2">
          <Label className="text-sm">Modelo</Label>
          <Select value={model} onValueChange={setModel}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currentProvider?.models.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* API Key (only for external providers) */}
        {provider !== "lovable" && (
          <div className="space-y-2">
            <Label className="text-sm">API Key</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  type={showApiKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setConnectionStatus("idle");
                  }}
                  placeholder={`Cole sua API key da ${currentProvider?.label ?? "IA"}`}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button
                variant="outline"
                onClick={handleTestConnection}
                disabled={testingConnection}
                className="gap-2 shrink-0"
              >
                {testingConnection ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : connectionStatus === "success" ? (
                  <CheckCircle className="h-4 w-4 text-green-500" />
                ) : connectionStatus === "error" ? (
                  <AlertTriangle className="h-4 w-4 text-destructive" />
                ) : (
                  <Cpu className="h-4 w-4" />
                )}
                Testar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {provider === "openai" && "Encontre sua API key em platform.openai.com → API Keys"}
              {provider === "google" && "Encontre sua API key em aistudio.google.com → API Keys"}
              {provider === "anthropic" && "Encontre sua API key em console.anthropic.com → API Keys"}
            </p>
          </div>
        )}

        {provider === "lovable" && (
          <div className="flex items-center gap-2 rounded-lg bg-primary/5 p-3">
            <CheckCircle className="h-4 w-4 text-primary shrink-0" />
            <p className="text-xs text-muted-foreground">
              Lovable AI já está configurado e pronto para uso. Sem necessidade de API key.
            </p>
          </div>
        )}
      </section>

      {/* System Prompt */}
      <section className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <Label className="font-semibold">Prompt do Sistema</Label>
        </div>
        <p className="text-xs text-muted-foreground">
          Instrução principal que define quem é a IA e como ela deve se comportar. Essa é a base de toda resposta.
        </p>
        <Textarea
          value={systemPrompt}
          onChange={(e) => setSystemPrompt(e.target.value)}
          rows={5}
          placeholder="Ex: Você é um consultor imobiliário especializado..."
          className="resize-y"
        />
      </section>

      {/* Tone */}
      <section className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-primary" />
          <Label className="font-semibold">Tom de Voz</Label>
        </div>
        <p className="text-xs text-muted-foreground">
          Defina como a IA deve se comunicar: formal, consultivo, amigável, técnico, etc.
        </p>
        <Textarea
          value={tone}
          onChange={(e) => setTone(e.target.value)}
          rows={3}
          placeholder="Ex: Profissional e consultivo, mas amigável..."
          className="resize-y"
        />
      </section>

      {/* Rules */}
      <section className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" />
          <Label className="font-semibold">Regras de Negócio</Label>
        </div>
        <p className="text-xs text-muted-foreground">
          Regras específicas que a IA deve seguir ao recomendar imóveis e interagir com corretores.
        </p>
        <Textarea
          value={rules}
          onChange={(e) => setRules(e.target.value)}
          rows={5}
          placeholder="Ex: Sempre cite o código do imóvel entre colchetes. Máximo 5 sugestões por resposta..."
          className="resize-y"
        />
      </section>

      <Separator />

      {/* Knowledge Docs */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              Base de Conhecimento
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Suba documentos (PDF, TXT, DOCX) com tabelas de preço, scripts de venda, informações de empreendimentos, etc.
              A IA usará esses documentos como referência nas respostas.
            </p>
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,.md,.docx"
              className="hidden"
              onChange={handleUpload}
            />
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Enviar Documento
            </Button>
          </div>
        </div>

        {docs.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            Nenhum documento enviado. Suba PDFs ou arquivos de texto para enriquecer a IA.
          </div>
        ) : (
          <div className="space-y-2">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3"
              >
                <FileText className="h-5 w-5 text-primary shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{doc.file_name}</p>
                  <p className="text-xs text-muted-foreground">
                    Enviado {formatDistanceToNow(new Date(doc.created_at), { addSuffix: true, locale: ptBR })}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                  onClick={() => handleDeleteDoc(doc)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
