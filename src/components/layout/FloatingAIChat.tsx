import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Bot, Send, Loader2, Sparkles, X, Minimize2, ImagePlus } from "lucide-react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import { toast } from "sonner";
import { supabase, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-client";
import { onOpenAIChat } from "@/lib/ai-chat-events";

type MessageContent = string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
type Msg = { role: "user" | "assistant"; content: MessageContent };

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

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-property-advisor`;

function getTextContent(content: MessageContent): string {
  if (typeof content === "string") return content;
  return content.filter((c) => c.type === "text").map((c) => (c as any).text).join("");
}

function getImages(content: MessageContent): string[] {
  if (typeof content === "string") return [];
  return content.filter((c) => c.type === "image_url").map((c) => (c as any).image_url.url);
}

export function FloatingAIChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [currentLead, setCurrentLead] = useState<LeadContext | null>(null);
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoSendRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Listen for lead context events
  useEffect(() => {
    return onOpenAIChat((lead) => {
      setCurrentLead(lead);
      setMessages([]);
      setOpen(true);

      const initialMsg = lead.price_range || lead.region || lead.notes
        ? `O cliente ${lead.name} está procurando imóveis${lead.price_range ? ` na faixa de ${lead.price_range}` : ""}${lead.region ? ` na região de ${lead.region}` : ""}${lead.notes ? `. Ele mencionou: "${lead.notes}"` : ""}. Quais imóveis você recomenda?`
        : `Quais são os melhores imóveis disponíveis para o cliente ${lead.name}?`;

      autoSendRef.current = true;
      setInput(initialMsg);
    });
  }, []);

  // Auto-send when triggered by lead context
  useEffect(() => {
    if (autoSendRef.current && input.trim()) {
      autoSendRef.current = false;
      handleSendWithContent(input, []);
      setInput("");
    }
  }, [input]);

  function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach((file) => {
      if (!file.type.startsWith("image/")) {
        toast.error("Apenas imagens são suportadas.");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error("Imagem muito grande. Máximo: 5MB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setPendingImages((prev) => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    });

    // Reset input so re-selecting same file works
    e.target.value = "";
  }

  function removePendingImage(index: number) {
    setPendingImages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSendWithContent(text: string, images: string[]) {
    if ((!text.trim() && images.length === 0) || isLoading) return;

    // Build user message content
    let userContent: MessageContent;
    if (images.length > 0) {
      const parts: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> = [];
      if (text.trim()) parts.push({ type: "text", text: text.trim() });
      images.forEach((img) => parts.push({ type: "image_url", image_url: { url: img } }));
      userContent = parts;
    } else {
      userContent = text.trim();
    }

    const userMsg: Msg = { role: "user", content: userContent };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setIsLoading(true);

    let assistantSoFar = "";

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const accessToken = session?.access_token;
      if (!accessToken) throw new Error("Sessão expirada. Faça login novamente.");

      const resp = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
          apikey: SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          messages: newMessages,
          lead: currentLead || undefined,
        }),
      });

      if (!resp.ok) {
        const errorData = await resp.json().catch(() => ({}));
        throw new Error(errorData.error || `Erro ${resp.status}`);
      }

      if (!resp.body) throw new Error("No response body");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let textBuffer = "";
      let streamDone = false;

      while (!streamDone) {
        const { done, value } = await reader.read();
        if (done) break;
        textBuffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
          let line = textBuffer.slice(0, newlineIndex);
          textBuffer = textBuffer.slice(newlineIndex + 1);

          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;

          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") { streamDone = true; break; }

          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (content) {
              assistantSoFar += content;
              setMessages((prev) => {
                const last = prev[prev.length - 1];
                if (last?.role === "assistant") {
                  return prev.map((m, i) => (i === prev.length - 1 ? { ...m, content: assistantSoFar } : m));
                }
                return [...prev, { role: "assistant", content: assistantSoFar }];
              });
            }
          } catch {
            textBuffer = line + "\n" + textBuffer;
            break;
          }
        }
      }

      // Final flush
      if (textBuffer.trim()) {
        for (let raw of textBuffer.split("\n")) {
          if (!raw) continue;
          if (raw.endsWith("\r")) raw = raw.slice(0, -1);
          if (raw.startsWith(":") || raw.trim() === "") continue;
          if (!raw.startsWith("data: ")) continue;
          const jsonStr = raw.slice(6).trim();
          if (jsonStr === "[DONE]") continue;
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (content) {
              assistantSoFar += content;
              setMessages((prev) => {
                const last = prev[prev.length - 1];
                if (last?.role === "assistant") {
                  return prev.map((m, i) => (i === prev.length - 1 ? { ...m, content: assistantSoFar } : m));
                }
                return [...prev, { role: "assistant", content: assistantSoFar }];
              });
            }
          } catch { /* ignore */ }
        }
      }
    } catch (e: any) {
      console.error("AI chat error:", e);
      toast.error(e.message || "Erro ao consultar IA");
      if (!assistantSoFar) setMessages((prev) => prev.slice(0, -1));
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSend() {
    const text = input.trim();
    const images = [...pendingImages];
    if (!text && images.length === 0) return;
    setInput("");
    setPendingImages([]);
    await handleSendWithContent(text, images);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return createPortal(
    <>
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleImageSelect}
      />

      {/* Floating button */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed z-50 w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/30 flex items-center justify-center text-white hover:scale-105 active:scale-95 transition-transform right-4 sm:bottom-6 sm:right-6"
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 4.5rem)' }}
          aria-label="Abrir assistente IA"
        >
          <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" />
        </button>
      )}

      {/* Chat panel — full screen on mobile */}
      {open && (
        <div className="fixed z-50 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 fade-in duration-200 inset-0 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[380px] sm:max-w-[calc(100vw-2rem)] sm:rounded-2xl sm:max-h-[calc(100vh-6rem)] bg-card border-0 sm:border sm:shadow-2xl sm:shadow-black/20">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-amber-500/15 to-orange-500/10 border-b">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center">
                <Sparkles className="h-4.5 w-4.5 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold">Pulse IA</p>
                <p className="text-[10px] text-muted-foreground">
                  {currentLead ? `Lead: ${currentLead.name}` : "Assistente de imóveis • Catálogo real"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {currentLead && (
                <Button variant="ghost" size="icon" className="h-7 w-7" title="Limpar contexto do lead" onClick={() => { setCurrentLead(null); setMessages([]); }}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setOpen(false)}>
                <Minimize2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Messages */}
          <ScrollArea className="flex-1 sm:h-[350px] px-4 py-3" ref={scrollRef as any}>
            <div className="space-y-3">
              {messages.length === 0 && !isLoading && (
                <div className="text-center py-8 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-400/20 to-orange-500/20 flex items-center justify-center mx-auto">
                    <Bot className="h-6 w-6 text-amber-500" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Olá! Sou o Pulse IA 👋</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-[260px] mx-auto">
                      Posso te ajudar a encontrar os melhores imóveis para seus clientes. Me diga o que o cliente procura!
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-[260px] mx-auto">
                      📷 Você também pode enviar fotos para eu analisar!
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 justify-center pt-1">
                    {[
                      "Apartamento 3q até 500k em Recife",
                      "Casa com piscina para aluguel",
                      "Imóveis para investidor",
                    ].map((s) => (
                      <button
                        key={s}
                        onClick={() => { setInput(s); }}
                        className="text-[11px] px-2.5 py-1.5 rounded-full border bg-muted/50 hover:bg-muted transition-colors text-muted-foreground"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((msg, i) => {
                const text = getTextContent(msg.content);
                const images = getImages(msg.content);
                return (
                  <div key={i} className={cn("flex gap-2", msg.role === "user" ? "justify-end" : "justify-start")}>
                    {msg.role === "assistant" && (
                      <div className="w-6 h-6 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="h-3.5 w-3.5 text-white" />
                      </div>
                    )}
                    <div className={cn(
                      "max-w-[85%] rounded-xl px-3 py-2 text-sm",
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/70 prose prose-sm prose-neutral dark:prose-invert max-w-none [&>p]:my-1 [&>ul]:my-1 [&>ol]:my-1 [&>h1]:text-sm [&>h2]:text-sm [&>h3]:text-xs"
                    )}>
                      {/* Show images in user messages */}
                      {images.length > 0 && (
                        <div className={cn("flex flex-wrap gap-1.5 mb-1.5", msg.role === "user" ? "" : "")}>
                          {images.map((img, idx) => (
                            <img
                              key={idx}
                              src={img}
                              alt="Imagem enviada"
                              className="rounded-lg max-h-32 max-w-full object-cover border border-white/20"
                            />
                          ))}
                        </div>
                      )}
                      {msg.role === "assistant" ? (
                        <ReactMarkdown>{text}</ReactMarkdown>
                      ) : (
                        text && <span className="whitespace-pre-wrap">{text}</span>
                      )}
                    </div>
                  </div>
                );
              })}
              {isLoading && messages[messages.length - 1]?.role !== "assistant" && (
                <div className="flex gap-2">
                  <div className="w-6 h-6 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shrink-0">
                    <Bot className="h-3.5 w-3.5 text-white" />
                  </div>
                  <div className="bg-muted/70 rounded-xl px-3 py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Pending images preview */}
          {pendingImages.length > 0 && (
            <div className="border-t px-3 py-2 flex gap-2 overflow-x-auto">
              {pendingImages.map((img, idx) => (
                <div key={idx} className="relative shrink-0 group">
                  <img src={img} alt="" className="h-14 w-14 rounded-lg object-cover border" />
                  <button
                    onClick={() => removePendingImage(idx)}
                    className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input */}
          <div className="border-t p-3 flex gap-2 items-end">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 h-10 w-10 text-muted-foreground hover:text-primary"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              title="Enviar imagem"
            >
              <ImagePlus className="h-5 w-5" />
            </Button>
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={currentLead ? `Pergunte sobre imóveis para ${currentLead.name}...` : "Descreva o que o cliente procura..."}
              className="min-h-[40px] max-h-[100px] resize-none text-sm"
              rows={1}
              disabled={isLoading}
            />
            <Button
              size="icon"
              className="shrink-0 h-10 w-10 bg-gradient-to-br from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-white"
              onClick={handleSend}
              disabled={(!input.trim() && pendingImages.length === 0) || isLoading}
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
