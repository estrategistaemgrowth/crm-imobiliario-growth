import { useState, useEffect } from "react";
import pulseLogo from "@/assets/pulse-logo.png";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogIn, Loader2, Zap, TrendingUp, Users, BarChart3 } from "lucide-react";
import { toast } from "sonner";

function FloatingParticle({ delay, x, size }: { delay: number; x: number; size: number }) {
  return (
    <div
      className="absolute rounded-full opacity-20 animate-float"
      style={{
        left: `${x}%`,
        bottom: `-${size}px`,
        width: `${size}px`,
        height: `${size}px`,
        background: "hsl(0 84% 60%)",
        animationDelay: `${delay}s`,
        animationDuration: `${6 + Math.random() * 6}s`,
      }}
    />
  );
}

const FEATURES = [
  { icon: Zap, text: "Distribuição automática de leads" },
  { icon: TrendingUp, text: "Métricas em tempo real" },
  { icon: Users, text: "Gamificação da equipe" },
  { icon: BarChart3, text: "Relatórios inteligentes" },
];

export default function Auth() {
  const { user, loading, signIn } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a]">
        <div className="relative">
          <div className="h-12 w-12 rounded-full border-2 border-red-500/30 border-t-red-500 animate-spin" />
          <div className="absolute inset-0 h-12 w-12 rounded-full border-2 border-red-400/10 border-b-red-400/40 animate-spin" style={{ animationDirection: "reverse", animationDuration: "1.5s" }} />
        </div>
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await signIn(loginEmail, loginPassword);
      toast.success("Login realizado com sucesso!");
    } catch (err: any) {
      const msg = err.message || "";
      // Infrastructure errors are handled by the fetch interceptor
      const infra = /(unregistered|invalid|legacy) api key|missing sub claim/i.test(msg);
      if (!infra) {
        toast.error(msg || "Erro ao fazer login.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-[#0a0a0a] overflow-hidden relative">
      {/* Animated background particles */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {Array.from({ length: 12 }).map((_, i) => (
          <FloatingParticle key={i} delay={i * 0.8} x={Math.random() * 100} size={4 + Math.random() * 12} />
        ))}
      </div>

      {/* Gradient orbs */}
      <div className="absolute top-[-200px] left-[-200px] w-[600px] h-[600px] rounded-full bg-red-500/5 blur-[120px] animate-pulse" />
      <div className="absolute bottom-[-200px] right-[-200px] w-[500px] h-[500px] rounded-full bg-red-600/8 blur-[100px] animate-pulse" style={{ animationDelay: "1s" }} />

      {/* Left panel - Branding */}
      <div className={`hidden lg:flex lg:w-1/2 flex-col justify-between p-12 relative transition-all duration-1000 ${mounted ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-10"}`}>
        <div>
          <div className="flex items-center gap-3 mb-16">
            <div className="relative group">
              <div className="absolute -inset-1 bg-red-500/20 rounded-2xl blur group-hover:bg-red-500/30 transition-colors duration-500" />
              <img src={pulseLogo} alt="Pulse" className="relative w-14 h-14 rounded-xl object-cover" />
            </div>
            <span className="text-3xl font-bold text-white tracking-tight">Pulse</span>
          </div>

          <h1 className="text-5xl font-bold text-white leading-tight mb-6">
            A máquina de gerar
            <br />
            <span className="text-red-500">leads.</span>
          </h1>
          <p className="text-lg text-gray-400 max-w-md mb-12">
            Motor exclusivo que faz o Comercial e o Marketing acelerarem as vendas.
          </p>

          <div className="space-y-5">
            {FEATURES.map(({ icon: Icon, text }, i) => (
              <div
                key={text}
                className={`flex items-center gap-4 transition-all duration-700 ${mounted ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-6"}`}
                style={{ transitionDelay: `${400 + i * 150}ms` }}
              >
                <div className="h-10 w-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                  <Icon className="h-5 w-5 text-red-400" />
                </div>
                <span className="text-gray-300">{text}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-sm text-gray-600">
          Pulse © 2025 — Gestão inteligente de leads imobiliários
        </p>
      </div>

      {/* Right panel - Login form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div
          className={`w-full max-w-md transition-all duration-700 ${mounted ? "opacity-100 translate-y-0 scale-100" : "opacity-0 translate-y-8 scale-95"}`}
          style={{ transitionDelay: "300ms" }}
        >
          {/* Mobile logo */}
          <div className="flex items-center justify-center gap-3 mb-10 lg:hidden">
            <div className="relative">
              <div className="absolute -inset-1 bg-red-500/20 rounded-2xl blur" />
              <img src={pulseLogo} alt="Pulse" className="relative w-12 h-12 rounded-xl object-cover" />
            </div>
            <span className="text-2xl font-bold text-white">Pulse</span>
          </div>

          <div className="relative">
            {/* Card glow */}
            <div className="absolute -inset-px rounded-2xl bg-gradient-to-b from-red-500/20 via-red-500/5 to-transparent" />

            <div className="relative rounded-2xl border border-white/10 bg-[#111111] p-8 sm:p-10 backdrop-blur-xl shadow-2xl shadow-red-950/20">
              <div className="mb-8">
                <h2 className="text-2xl font-bold text-white mb-2">Bem-vindo de volta</h2>
                <p className="text-gray-400 text-sm">Entre com suas credenciais para acessar</p>
              </div>

              <form onSubmit={handleLogin} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="login-email" className="text-gray-300 text-sm font-medium">
                    Email
                  </Label>
                  <div className="relative group">
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="seu@email.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      required
                      className="h-12 bg-white/5 border-white/10 text-white placeholder:text-gray-500 focus:border-red-500/50 focus:ring-red-500/20 transition-all duration-300 rounded-xl"
                    />
                    <div className="absolute inset-0 rounded-xl bg-red-500/5 opacity-0 group-focus-within:opacity-100 transition-opacity duration-300 pointer-events-none" />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="login-password" className="text-gray-300 text-sm font-medium">
                    Senha
                  </Label>
                  <div className="relative group">
                    <Input
                      id="login-password"
                      type="password"
                      placeholder="••••••••"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      className="h-12 bg-white/5 border-white/10 text-white placeholder:text-gray-500 focus:border-red-500/50 focus:ring-red-500/20 transition-all duration-300 rounded-xl"
                    />
                    <div className="absolute inset-0 rounded-xl bg-red-500/5 opacity-0 group-focus-within:opacity-100 transition-opacity duration-300 pointer-events-none" />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 rounded-xl bg-red-500 hover:bg-red-600 text-white font-semibold text-base gap-2 transition-all duration-300 hover:shadow-lg hover:shadow-red-500/25 active:scale-[0.98] disabled:opacity-60 border-0"
                >
                  {submitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <LogIn className="h-5 w-5" />
                  )}
                  Entrar
                </Button>
              </form>

              {/* Decorative bottom line */}
              <div className="mt-8 flex items-center gap-3">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-red-500/20 to-transparent" />
                <Zap className="h-3 w-3 text-red-500/40" />
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-red-500/20 to-transparent" />
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-gray-600 mt-8 lg:hidden">
            Pulse © 2025 — Gestão inteligente de leads imobiliários
          </p>
        </div>
      </div>

      <style>{`
        @keyframes float {
          0%, 100% { transform: translateY(0) scale(1); opacity: 0.15; }
          50% { transform: translateY(-100vh) scale(1.5); opacity: 0.05; }
        }
        .animate-float { animation: float linear infinite; }
      `}</style>
    </div>
  );
}
