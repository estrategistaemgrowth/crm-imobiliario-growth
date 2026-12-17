import { useState } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  HelpCircle, Clock, Users, Trophy, Zap, Package, MessageSquare,
  CheckCircle2, RotateCcw, ArrowRight, Copy, Share2,
  ChevronDown, ChevronUp,
} from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    id: "overview",
    number: 1,
    title: "Visão Geral do Sistema",
    icon: HelpCircle,
    color: "from-blue-500 to-cyan-500",
    summary: "Entenda como o Pulse funciona e o fluxo completo de um lead.",
    details: [
      {
        heading: "O que é o Pulse?",
        text: "O Pulse é o sistema de gestão de leads da equipe. Ele automatiza a distribuição de leads entre os corretores, monitora o tempo de resposta (SLA), e gamifica o processo para incentivar a performance.",
      },
      {
        heading: "Fluxo completo de um lead",
        steps: [
          "Um novo lead chega (via site, WhatsApp, Meta Ads, etc.)",
          "O sistema distribui automaticamente para o próximo corretor disponível",
          "O corretor recebe notificação via Push e WhatsApp",
          "O cronômetro de 10 minutos começa (SLA)",
          "O corretor completa a tarefa '1ª Mensagem Enviada'",
          "O lead fica travado com o corretor (não será redistribuído)",
          "O corretor completa as demais tarefas e ganha pontos",
        ],
      },
    ],
  },
  {
    id: "distribution",
    number: 2,
    title: "Distribuição de Leads",
    icon: Users,
    color: "from-green-500 to-emerald-500",
    summary: "Como os leads são distribuídos entre a equipe.",
    details: [
      {
        heading: "Rodízio automático (Round-Robin)",
        text: "Quando um novo lead chega, o sistema busca o próximo corretor disponível. A prioridade vai para quem recebeu menos leads no dia, garantindo uma distribuição equilibrada.",
      },
      {
        heading: "Quem recebe leads?",
        text: "Para receber leads, o corretor precisa atender a TODOS estes critérios:",
        steps: [
          "Estar com o status 'Recebendo leads' ativado",
          "Ter cota disponível no dia (não ter atingido o limite)",
          "Estar no departamento correto (vendas)",
        ],
      },
      {
        heading: "Cota diária",
        text: "Cada corretor tem uma cota base de 15 leads por dia. Ao completar suas tarefas, você pode ganhar até 5 leads bônus extras. A cota reinicia toda meia-noite automaticamente.",
      },
    ],
  },
  {
    id: "sla",
    number: 3,
    title: "SLA — Os 10 Minutos Decisivos",
    icon: Clock,
    color: "from-orange-500 to-amber-500",
    summary: "Entenda o tempo que você tem para atender cada lead.",
    details: [
      {
        heading: "O que é o SLA?",
        text: "SLA (Service Level Agreement) é o prazo máximo que você tem para fazer o primeiro contato com um lead. No Pulse, esse prazo é de 10 minutos.",
      },
      {
        heading: "Como funciona na prática?",
        steps: [
          "Você recebe um lead → cronômetro de 10 minutos inicia",
          "Você precisa completar a tarefa '1ª Mensagem Enviada'",
          "Se completar a tempo → lead fica com você ✅",
          "Se NÃO completar → lead é redistribuído automaticamente ❌",
        ],
      },
      {
        heading: "⏰ Horário de monitoramento",
        text: "O SLA só é monitorado entre 08h e 20h (horário de Brasília). Fora desse horário, leads que chegam NÃO sofrem redistribuição automática — mas é sempre bom atender o mais rápido possível!",
      },
    ],
  },
  {
    id: "redistribution",
    number: 4,
    title: "Redistribuição Automática",
    icon: RotateCcw,
    color: "from-red-500 to-rose-500",
    summary: "O que acontece quando o SLA estoura.",
    details: [
      {
        heading: "Perdi o SLA — e agora?",
        text: "Se os 10 minutos passarem sem você enviar a 1ª mensagem, o lead é automaticamente retirado da sua lista e redistribuído para outro corretor disponível. Isso acontece instantaneamente.",
      },
      {
        heading: "Limite de redistribuições",
        text: "Um lead pode ser redistribuído até 5 vezes (totalizando 6 atribuições). Se nenhum corretor atender no prazo, o lead vai para o Pool Manual.",
        steps: [
          "1ª atribuição → Corretor A (SLA estourou)",
          "2ª atribuição → Corretor B (SLA estourou)",
          "... até a 6ª atribuição",
          "Se ninguém atender → vai para o Pool Manual",
        ],
      },
      {
        heading: "⚠️ Importante",
        text: "Uma vez redistribuído, o lead NÃO pode ser recuperado. Ele pertence ao novo corretor. Por isso, aja rápido quando receber uma notificação!",
      },
    ],
  },
  {
    id: "tasks",
    number: 5,
    title: "Tarefas do Lead",
    icon: CheckCircle2,
    color: "from-violet-500 to-purple-500",
    summary: "As tarefas que você precisa completar para cada lead.",
    details: [
      {
        heading: "4 tarefas automáticas",
        text: "Ao receber um lead, o sistema cria automaticamente estas tarefas:",
        steps: [
          "1ª Mensagem Enviada — a mais importante! Trava o lead com você (10 pts)",
          "Follow-up Agendado — agende o próximo contato (8 pts)",
          "Objeção Registrada — registre as objeções do cliente (15 pts)",
          "Follow-up Realizado — confirme que fez o follow-up (12 pts)",
        ],
      },
      {
        heading: "Tarefas manuais (opcionais)",
        text: "Conforme a negociação avança, você pode criar:",
        steps: [
          "Visita Agendada — quando marcar uma visita ao imóvel (20 pts)",
          "Proposta Enviada — quando enviar uma proposta formal (18 pts)",
        ],
      },
      {
        heading: "🔒 A tarefa '1ª Mensagem Enviada'",
        text: "Esta é a tarefa mais crítica! Ao completá-la: o lead muda automaticamente para 'Em Atendimento', o cronômetro de SLA para, e o lead fica travado com você. Sem ela, você corre o risco de perder o lead por redistribuição.",
      },
    ],
  },
  {
    id: "notifications",
    number: 6,
    title: "Notificações",
    icon: MessageSquare,
    color: "from-teal-500 to-cyan-500",
    summary: "Como você é avisado sobre novos leads.",
    details: [
      {
        heading: "Dois canais simultâneos",
        text: "Quando um lead é atribuído a você, o sistema envia DUAS notificações ao mesmo tempo:",
        steps: [
          "📱 Push Notification — aparece no navegador e no celular",
          "💬 WhatsApp — mensagem direta no seu WhatsApp cadastrado",
        ],
      },
      {
        heading: "💡 Dicas para não perder leads",
        steps: [
          "Mantenha as notificações do navegador ATIVADAS",
          "Deixe o WhatsApp com som e vibração ligados",
          "Verifique o sistema regularmente durante o horário comercial",
          "Aja nos primeiros 5 minutos para ter margem de segurança",
        ],
      },
    ],
  },
  {
    id: "gamification",
    number: 7,
    title: "Gamificação e Ranking",
    icon: Trophy,
    color: "from-yellow-500 to-amber-500",
    summary: "Como ganhar pontos e subir no ranking.",
    details: [
      {
        heading: "Pontuação por tarefa",
        steps: [
          "1ª Mensagem Enviada → 10 pontos",
          "Follow-up Agendado → 8 pontos",
          "Follow-up Realizado → 12 pontos",
          "Objeção Registrada → 15 pontos",
          "Proposta Enviada → 18 pontos",
          "Visita Agendada → 20 pontos",
        ],
      },
      {
        heading: "Tabela de níveis",
        steps: [
          "Nível 1: Iniciante (0 pts)",
          "Nível 2: Aprendiz (250 pts)",
          "Nível 3: Intermediário (800 pts)",
          "Nível 4: Avançado (2.000 pts)",
          "Nível 5: Especialista (5.000 pts)",
          "Nível 6: Master (10.000 pts)",
        ],
      },
      {
        heading: "Ranking mensal",
        text: "Todo mês o ranking é salvo e reiniciado. Destaque-se na equipe completando tarefas consistentemente e atendendo leads com agilidade!",
      },
    ],
  },
  {
    id: "pool",
    number: 8,
    title: "Pool de Leads",
    icon: Package,
    color: "from-slate-500 to-gray-500",
    summary: "Leads disponíveis para solicitação manual.",
    details: [
      {
        heading: "O que é o Pool?",
        text: "O Pool é um banco de leads que não estão atribuídos a nenhum corretor. Leads vão para o pool quando:",
        steps: [
          "Nenhum corretor está disponível no momento da distribuição",
          "O lead atingiu o limite de 6 atribuições sem ser atendido",
          "Um corretor foi pausado e seus leads foram devolvidos",
        ],
      },
      {
        heading: "Como solicitar leads do Pool?",
        text: "Você pode solicitar leads do pool manualmente se atender a dois requisitos:",
        steps: [
          "Ter cota disponível no dia",
          "Ter pelo menos 50% das suas tarefas atuais concluídas",
        ],
      },
    ],
  },
];

export default function GuidePage() {
  const [expandedStep, setExpandedStep] = useState<string | null>("overview");

  const toggleStep = (id: string) => {
    setExpandedStep((prev) => (prev === id ? null : id));
  };

  const shareUrl = `${window.location.origin}/guia`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    toast.success("Link copiado! Compartilhe com sua equipe.");
  };

  return (
    <AppLayout>
      <PageHeader
        title="Guia do Sistema"
        description="Aprenda como o Pulse funciona passo a passo"
        action={
          <Button onClick={handleCopyLink} variant="outline" className="gap-2">
            <Share2 className="h-4 w-4" />
            Copiar link para compartilhar
          </Button>
        }
      />

      {/* Quick summary card */}
      <div className="rounded-2xl border bg-gradient-to-br from-primary/5 via-background to-primary/5 p-5 sm:p-8 mb-8">
        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Zap className="h-6 w-6 text-primary" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold">Resumo rápido</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Lead chega → Distribuição automática por rodízio → Você recebe notificação (Push + WhatsApp)
              → Tem <strong>10 minutos</strong> para enviar a 1ª mensagem → Completa as tarefas do lead
              → Ganha pontos e sobe no ranking. Se não atender a tempo, o lead é redistribuído automaticamente.
            </p>
          </div>
        </div>
      </div>

      {/* Steps */}
      <div className="space-y-4 pb-8">
        {STEPS.map((step) => {
          const Icon = step.icon;
          const isExpanded = expandedStep === step.id;

          return (
            <div
              key={step.id}
              className={cn(
                "rounded-xl border transition-all duration-300 overflow-hidden",
                isExpanded ? "shadow-lg border-primary/20" : "hover:border-primary/10"
              )}
            >
              {/* Header */}
              <button
                onClick={() => toggleStep(step.id)}
                className="w-full flex items-center gap-4 p-5 text-left"
              >
                <div className={cn(
                  "w-11 h-11 rounded-xl bg-gradient-to-br flex items-center justify-center text-white shrink-0 shadow-md",
                  step.color
                )}>
                  <span className="text-base font-bold">{step.number}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                    <h3 className="font-semibold text-sm sm:text-base truncate">{step.title}</h3>
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 line-clamp-1">{step.summary}</p>
                </div>
                <div className="shrink-0">
                  {isExpanded ? (
                    <ChevronUp className="h-5 w-5 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
              </button>

              {/* Content */}
              {isExpanded && (
                <div className="px-5 pb-6 pt-0 border-t">
                  <div className="pt-5 space-y-6 ml-0 sm:ml-[3.75rem]">
                    {step.details.map((block, i) => (
                      <div key={i} className="space-y-2">
                        <h4 className="font-semibold text-sm">{block.heading}</h4>
                        {block.text && (
                          <p className="text-sm text-muted-foreground leading-relaxed">{block.text}</p>
                        )}
                        {block.steps && (
                          <ul className="space-y-1.5 mt-2">
                            {block.steps.map((s, j) => (
                              <li key={j} className="flex items-start gap-2 text-sm text-muted-foreground">
                                <ArrowRight className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                                <span>{s}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Share footer */}
      <div className="rounded-xl border bg-muted/30 p-5 sm:p-6 mb-8">
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="flex-1 text-center sm:text-left">
            <h3 className="font-semibold text-sm">Compartilhe com sua equipe</h3>
            <p className="text-xs text-muted-foreground mt-1">Copie o link abaixo e envie para os corretores</p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <code className="flex-1 sm:flex-none text-xs bg-background border rounded-lg px-3 py-2 truncate max-w-[300px]">
              {shareUrl}
            </code>
            <Button size="sm" onClick={handleCopyLink} className="gap-1.5 shrink-0">
              <Copy className="h-3.5 w-3.5" /> Copiar
            </Button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
