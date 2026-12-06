import React, { createContext, useContext, useEffect, useState } from "react";
import {
  clearDjangoAuth,
  djangoFetch,
  getDjangoAuth,
  isDjangoApiConfigured,
  setDjangoAuth,
} from "../lib/djangoApi";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const authMode = isDjangoApiConfigured
    ? "django"
    : isSupabaseConfigured
    ? "supabase"
    : "none";

  const [session, setSession] = useState(() =>
    authMode === "django" ? getDjangoAuth() : null
  );
  const [loading, setLoading] = useState(authMode === "supabase");

  useEffect(() => {
    if (authMode !== "supabase" || !supabase) {
      setLoading(false);
      return undefined;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [authMode]);

  const setDjangoSession = (authPayload) => {
    setDjangoAuth(authPayload);
    setSession(authPayload);
  };

  const signIn = async (identifier, password) => {
    if (authMode === "django") {
      const data = await djangoFetch("/api/auth/login/", {
        method: "POST",
        body: { identifier: identifier.trim(), password },
      });
      setDjangoSession(data);
      return data;
    }

    if (!supabase) {
      throw new Error(
        "No backend configured. Set VITE_API_BASE_URL or Supabase credentials in .env."
      );
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: identifier.trim(),
      password,
    });
    if (error) throw error;
    return data;
  };

  const signUp = async (email, password) => {
    if (!supabase) {
      throw new Error("Supabase is not configured.");
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    return data;
  };

  const signOut = async () => {
    if (authMode === "django") {
      clearDjangoAuth();
      setSession(null);
      return;
    }
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        authMode,
        isConfigured: authMode !== "none",
        signIn,
        signUp,
        signOut,
        setDjangoSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
