import React, { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2, LogIn, Shield } from "lucide-react";
import { BlockedSupportBox } from "../components/BlockedSupportBox";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const navigate = useNavigate();
  const { user, loading, authMode, isConfigured, signIn } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!loading && user) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err?.message || "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#f3f6f5] px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-teal-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Portal Home</span>
        </Link>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="space-y-3">
            <img
              src="/images/reconmart-logo.png"
              alt="ReconMart"
              className="h-9 w-auto object-contain"
            />
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white">
                <Shield className="h-5 w-5 text-emerald-200" />
              </span>
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">
                  Store Admin Login
                </h1>
                <p className="text-xs text-slate-500">
                  Manage stock, PTR/PTC prices &amp; QR standee
                </p>
              </div>
            </div>
          </div>

          {!isConfigured && (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-bold">Backend Setup Required</p>
              <p className="mt-0.5">
                Configure <code className="font-mono">VITE_API_BASE_URL</code>{" "}
                or Supabase keys in <code className="font-mono">.env</code> to
                enable Store Admin sign-in.
              </p>
            </div>
          )}

          {error && (
            <div className="mt-4 space-y-3">
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
                {error}
              </div>
              {error.toLowerCase().includes("blocked") && (
                <BlockedSupportBox
                  compact
                  title="Store Blocked — Contact Support Team"
                  description="If your pharmacy store QR or login has been blocked, reach out to ReconMart Support to reactivate your account."
                />
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-bold text-slate-700"
              >
                {authMode === "django"
                  ? "Email, Username, or Phone"
                  : "Email Address"}
              </label>
              <input
                id="login-email"
                type={authMode === "django" ? "text" : "email"}
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  authMode === "django"
                    ? "owner@pharmacy.in or demomedical"
                    : "owner@pharmacy.in"
                }
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-slate-700"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-extrabold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              <span>Sign In to Store Admin</span>
            </button>
          </form>

          <p className="mt-5 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
            New pharmacy?{" "}
            <Link
              to="/register"
              className="font-bold text-teal-700 hover:underline"
            >
              Register your store
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
