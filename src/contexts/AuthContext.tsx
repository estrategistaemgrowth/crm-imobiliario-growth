import { createContext, useContext, useState, useEffect, useRef, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase-client";

export interface Profile {
  id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export type AppRole = "admin" | "corretor" | "marketing" | "marketing_lead";

interface AuthState {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: AppRole | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  isAdmin: boolean;
  isCorretor: boolean;
  isMarketing: boolean;
  isMarketingLead: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string, role: AppRole) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function hasValidUserAccessToken(session: Session | null) {
  const token = session?.access_token;
  if (!token) return false;

  try {
    const [, payload] = token.split(".");
    if (!payload) return false;

    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return Boolean(decoded?.sub && decoded?.role === "authenticated");
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    session: null,
    profile: null,
    role: null,
    loading: true,
  });

  const lastLoadedUserId = useRef<string | null>(null);
  const clearingInvalidSession = useRef(false);

  async function clearInvalidSession(reason: string) {
    if (clearingInvalidSession.current) return;
    clearingInvalidSession.current = true;
    console.warn(`[auth] Limpando sessão inválida: ${reason}`);

    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch (err) {
      console.warn("[auth] Falha ao limpar sessão local:", err);
    }

    lastLoadedUserId.current = null;
    setState({
      user: null,
      session: null,
      profile: null,
      role: null,
      loading: false,
    });
    clearingInvalidSession.current = false;
  }

  useEffect(() => {
    // Track whether onAuthStateChange already handled the session so
    // the getSession() path doesn't race against it.
    let authChangeHandled = false;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (clearingInvalidSession.current) return;
        authChangeHandled = true;

        if (session?.user) {
          // Always update session/user tokens, but skip profile re-fetch for same user
          setState((prev) => ({ ...prev, session, user: session.user }));

          if (session.user.id === lastLoadedUserId.current) {
            // Same user — profile/role already loaded, just ensure loading is false
            setState((prev) => ({ ...prev, loading: false }));
            return;
          }

          // New user — fetch profile and role
          setTimeout(() => {
            fetchProfileAndRole(session.user.id);
          }, 0);
        } else {
          lastLoadedUserId.current = null;
          setState((prev) => ({
            ...prev,
            user: null,
            session: null,
            profile: null,
            role: null,
            loading: false,
          }));
        }
      }
    );

    supabase.auth.getSession().then(async ({ data: { session }, error }) => {
      // If onAuthStateChange already fired (common in Supabase v2+),
      // skip this path entirely to avoid race conditions.
      if (authChangeHandled) return;

      if (error) {
        console.warn("[auth] getSession error:", error.message);
        await clearInvalidSession(error.message);
        return;
      }

      if (!session) {
        setState((prev) => ({ ...prev, loading: false }));
        return;
      }

      if (!hasValidUserAccessToken(session)) {
        console.warn("[auth] Token local inválido detectado no getSession");
        await clearInvalidSession("token local inválido ou antigo");
        return;
      }

      // Token structure is valid — trust it. The SDK will auto-refresh if needed.
      // No need for an extra getUser() call that can race with onAuthStateChange.
      setState((prev) => ({ ...prev, loading: false }));
    }).catch(async (err) => {
      if (authChangeHandled) return;
      console.warn("[auth] getSession catch:", err?.message);
      await clearInvalidSession(err?.message || "falha ao validar sessão");
    });

    return () => subscription.unsubscribe();
  }, []);

  async function fetchProfileAndRole(userId: string) {
    try {
      const [profileRes, roleRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).single(),
        supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
      ]);

      if (profileRes.error) {
        console.error("[auth] Failed to fetch profile:", profileRes.error.message);
      }
      if (roleRes.error) {
        console.error("[auth] Failed to fetch role:", roleRes.error.message);
      }

      // Only clear session on 401 (truly invalid auth). 403 = RLS denial, not invalid session.
      if ([401].includes(profileRes.status) || [401].includes(roleRes.status)) {
        console.warn("[auth] fetchProfileAndRole got 401 — clearing session");
        await clearInvalidSession(profileRes.error?.message || roleRes.error?.message || "acesso negado");
        return;
      }

      lastLoadedUserId.current = userId;
      setState((prev) => ({
        ...prev,
        profile: profileRes.data ?? null,
        role: (roleRes.data?.role as AppRole) ?? null,
        loading: false,
      }));
    } catch (err) {
      console.error("[auth] fetchProfileAndRole error:", err);
      setState((prev) => ({ ...prev, loading: false }));
    }
  }

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function signUp(email: string, password: string, name: string, role: AppRole) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;

    if (data.user) {
      const { error: roleError } = await supabase
        .from("user_roles")
        .insert({ user_id: data.user.id, role });
      if (roleError) throw roleError;
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  const value: AuthContextValue = {
    ...state,
    isAdmin: state.role === "admin",
    isCorretor: state.role === "corretor",
    isMarketing: state.role === "marketing" || state.role === "marketing_lead",
    isMarketingLead: state.role === "marketing_lead",
    signIn,
    signUp,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
