import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Headphones,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  DEFAULT_PLATFORM_PRICING,
  fetchPublicPricing,
  sendPublicAIChatMessage,
  submitPublicSupportRequest,
} from "../services/platformAdminService";

const HIDDEN_ROUTE_PREFIXES = [
  "/reconmart-admin",
  "/meddisclose-admin",
  "/platform-admin",
  "/admin/standee",
];

const NON_STORE_PREFIXES = new Set([
  "login",
  "register",
  "admin",
  "reconmart-admin",
  "meddisclose-admin",
  "platform-admin",
]);

function formatWhatsappDigits(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function extractStoreSlugFromPath(pathname) {
  const parts = String(pathname || "")
    .split("/")
    .filter(Boolean);
  if (parts.length >= 2 && parts[1] === "home" && !NON_STORE_PREFIXES.has(parts[0])) {
    return parts[0];
  }
  return "";
}

const DEFAULT_SUGGESTIONS = [
  "Annual plan pricing kya hai?",
  "How do I register my store?",
  "How to upload weekly stock CSV?",
  "Connect on WhatsApp Support",
];

export function SupportChatWidget() {
  const location = useLocation();
  const isHidden = HIDDEN_ROUTE_PREFIXES.some((prefix) =>
    location.pathname.startsWith(prefix)
  );
  const storeSlug = useMemo(
    () => extractStoreSlugFromPath(location.pathname),
    [location.pathname]
  );

  const [config, setConfig] = useState(DEFAULT_PLATFORM_PRICING);
  const [open, setOpen] = useState(false);
  const [activeMode, setActiveMode] = useState("ai"); // "ai" | "whatsapp"

  // AI conversation state
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState(DEFAULT_SUGGESTIONS);
  const [inputText, setInputText] = useState("");
  const [sendingAi, setSendingAi] = useState(false);
  const [aiError, setAiError] = useState("");
  const [handoffText, setHandoffText] = useState(
    "Hello ReconMart Support Team, I need help with ReconMart."
  );

  // WhatsApp / Support quick callback state
  const [waCustomNote, setWaCustomNote] = useState("");
  const [cbName, setCbName] = useState("");
  const [cbPhone, setCbPhone] = useState("");
  const [cbMsg, setCbMsg] = useState("");
  const [cbSending, setCbSending] = useState(false);
  const [cbError, setCbError] = useState("");
  const [cbSuccess, setCbSuccess] = useState("");

  const messagesEndRef = useRef(null);

  useEffect(() => {
    let active = true;
    fetchPublicPricing().then((data) => {
      if (!active || !data) return;
      setConfig({ ...DEFAULT_PLATFORM_PRICING, ...data });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleOpenEvent = (event) => {
      const mode = event?.detail?.mode === "whatsapp" ? "whatsapp" : "ai";
      setActiveMode(mode);
      setOpen(true);
    };
    window.addEventListener("reconmart:open-support", handleOpenEvent);
    return () => {
      window.removeEventListener("reconmart:open-support", handleOpenEvent);
    };
  }, []);

  useEffect(() => {
    const welcome =
      config.ai_welcome_message || DEFAULT_PLATFORM_PRICING.ai_welcome_message;
    setMessages((prev) => {
      if (prev.length === 0) {
        return [{ role: "assistant", content: welcome }];
      }
      return prev;
    });
  }, [config.ai_welcome_message]);

  useEffect(() => {
    if (open && activeMode === "ai") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open, activeMode]);

  if (isHidden) {
    return null;
  }

  const aiEnabled = config.ai_assistant_enabled !== false;
  const assistantName =
    config.ai_assistant_name || "ReconMart AI Assistant";
  const supportEmail = (config.support_email || "support@reconmart.com").trim();
  const supportPhone = (config.support_phone || "").trim();
  const whatsappDigits = formatWhatsappDigits(
    config.support_whatsapp || supportPhone
  );

  const buildWhatsappUrl = (textOverride) => {
    if (!whatsappDigits) return "";
    const text =
      textOverride ||
      waCustomNote.trim() ||
      handoffText ||
      `Hello ReconMart Support Team${
        storeSlug ? ` (Store: ${storeSlug})` : ""
      }, I need assistance.`;
    return `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(text)}`;
  };

  const handleSendAiMessage = async (rawText) => {
    const text = String(rawText ?? inputText).trim();
    if (!text || sendingAi) return;

    const historySnapshot = messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-10);

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setInputText("");
    setAiError("");
    setSendingAi(true);

    try {
      const res = await sendPublicAIChatMessage({
        message: text,
        history: historySnapshot,
        store_slug: storeSlug,
      });
      const reply =
        res?.reply ||
        "Thanks for reaching out! Please contact ReconMart Support via WhatsApp or email.";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: reply,
          provider: res?.provider || "built_in",
        },
      ]);
      if (Array.isArray(res?.suggestions) && res.suggestions.length > 0) {
        setSuggestions(res.suggestions);
      }
      if (res?.whatsapp_handoff_text) {
        setHandoffText(res.whatsapp_handoff_text);
      }
    } catch (err) {
      setAiError(
        err?.message ||
          "AI assistant could not reply right now. Please try WhatsApp Support."
      );
    } finally {
      setSendingAi(false);
    }
  };

  const handleResetChat = () => {
    setMessages([
      {
        role: "assistant",
        content:
          config.ai_welcome_message ||
          DEFAULT_PLATFORM_PRICING.ai_welcome_message,
      },
    ]);
    setSuggestions(DEFAULT_SUGGESTIONS);
    setAiError("");
  };

  const handleSubmitCallback = async (e) => {
    e.preventDefault();
    setCbError("");
    setCbSuccess("");
    if (!cbName.trim() || !cbPhone.trim() || !cbMsg.trim()) {
      setCbError("Please enter your name, WhatsApp/mobile number, and message.");
      return;
    }
    setCbSending(true);
    try {
      const res = await submitPublicSupportRequest({
        store_slug: storeSlug || "",
        store_name: storeSlug ? `Store ${storeSlug}` : "Website Visitor",
        contact_name: cbName.trim(),
        contact_phone: cbPhone.trim(),
        message: `[WhatsApp/Chat Support] ${cbMsg.trim()}`,
      });
      setCbSuccess(
        res?.detail ||
          "Support request sent! ReconMart Support Team will message you on WhatsApp/call shortly."
      );
      setCbName("");
      setCbPhone("");
      setCbMsg("");
    } catch (err) {
      setCbError(err?.message || "Failed to send support request.");
    } finally {
      setCbSending(false);
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2.5 sm:bottom-5 sm:right-5 print:hidden">
      {/* Open Drawer */}
      {open && (
        <div
          role="dialog"
          aria-label="ReconMart AI & WhatsApp Support"
          className="pointer-events-auto flex w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-900 via-teal-800 to-emerald-800 px-4 py-3 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                  {activeMode === "ai" ? (
                    <Sparkles className="h-4.5 w-4.5 text-emerald-200" />
                  ) : (
                    <MessageCircle className="h-4.5 w-4.5 text-emerald-200" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold sm:text-sm">
                    {activeMode === "ai" ? assistantName : "WhatsApp & Support"}
                  </p>
                  <p className="truncate text-[10px] text-emerald-100/90">
                    {storeSlug
                      ? `Store Context: ${storeSlug}`
                      : "UPFSDA Compliance • Mon–Sat Support"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {activeMode === "ai" && aiEnabled && (
                  <button
                    type="button"
                    onClick={handleResetChat}
                    title="New conversation"
                    className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close support chat"
                  className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-xl bg-black/20 p-1 text-[11px] font-bold">
              {aiEnabled && (
                <button
                  type="button"
                  onClick={() => setActiveMode("ai")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                    activeMode === "ai"
                      ? "bg-white text-emerald-950 shadow-xs"
                      : "text-emerald-100 hover:bg-white/10"
                  }`}
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>AI Chat</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveMode("whatsapp")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  !aiEnabled ? "col-span-2" : ""
                } ${
                  activeMode === "whatsapp"
                    ? "bg-white text-emerald-950 shadow-xs"
                    : "text-emerald-100 hover:bg-white/10"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp Support</span>
              </button>
            </div>
          </div>

          {/* BODY: AI CONVERSATION */}
          {activeMode === "ai" && aiEnabled && (
            <>
              <div className="max-h-72 min-h-[220px] space-y-2.5 overflow-y-auto bg-slate-50 px-3.5 py-3 text-xs">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex ${
                      m.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3 py-2 leading-relaxed shadow-2xs ${
                        m.role === "user"
                          ? "rounded-br-sm bg-emerald-700 text-white"
                          : "rounded-bl-sm border border-slate-200 bg-white text-slate-800"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                ))}

                {sendingAi && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                      <span>Thinking...</span>
                    </div>
                  </div>
                )}

                {aiError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                    {aiError}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Quick Suggestions */}
              {suggestions.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3 py-2">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={sendingAi}
                      onClick={() => {
                        if (s.toLowerCase().includes("whatsapp")) {
                          setActiveMode("whatsapp");
                        } else {
                          handleSendAiMessage(s);
                        }
                      }}
                      className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendAiMessage();
                }}
                className="flex items-center gap-2 border-t border-slate-200 bg-white px-3 py-2.5"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    storeSlug
                      ? "Ask about medicines, prices or store..."
                      : "Ask AI about plans, QR, stock upload..."
                  }
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingAi || !inputText.trim()}
                  aria-label="Send message to AI"
                  className="inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>

              {/* WhatsApp Handoff Footer */}
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-3.5 py-2 text-[10px]">
                <span className="font-semibold text-slate-500">
                  Need a human support agent?
                </span>
                {whatsappDigits ? (
                  <a
                    href={buildWhatsappUrl(handoffText)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-extrabold text-emerald-700 hover:underline"
                  >
                    <MessageCircle className="h-3 w-3" />
                    <span>Continue on WhatsApp</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveMode("whatsapp")}
                    className="inline-flex items-center gap-1 font-extrabold text-emerald-700 hover:underline"
                  >
                    <Headphones className="h-3 w-3" />
                    <span>Request WhatsApp Callback</span>
                  </button>
                )}
              </div>
            </>
          )}

          {/* BODY: WHATSAPP & HUMAN SUPPORT */}
          {(activeMode === "whatsapp" || !aiEnabled) && (
            <div className="max-h-96 space-y-3 overflow-y-auto bg-slate-50 p-4 text-xs">
              {whatsappDigits ? (
                <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="font-extrabold text-emerald-950">
                    Chat Directly on WhatsApp
                  </p>
                  <textarea
                    rows={2}
                    value={waCustomNote}
                    onChange={(e) => setWaCustomNote(e.target.value)}
                    placeholder="Optional message to pre-fill on WhatsApp (e.g. Store registration help, plan upgrade, QR unblock)..."
                    className="w-full rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                  <a
                    href={buildWhatsappUrl()}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Start WhatsApp Chat</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-950">
                  <p className="font-extrabold">WhatsApp Callback Request</p>
                  <p className="mt-0.5 leading-relaxed text-amber-900">
                    Leave your WhatsApp number and query below — our support team will reply right away on WhatsApp or email.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <a
                  href={`mailto:${supportEmail}?subject=${encodeURIComponent(
                    `ReconMart Support${storeSlug ? ` (${storeSlug})` : ""}`
                  )}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                >
                  <Mail className="h-3.5 w-3.5 text-teal-700" />
                  <span className="truncate">{supportEmail}</span>
                </a>
                {supportPhone && (
                  <a
                    href={`tel:${supportPhone.replace(/\s+/g, "")}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                  >
                    <Phone className="h-3.5 w-3.5 text-teal-700" />
                    <span>{supportPhone}</span>
                  </a>
                )}
              </div>

              <form
                onSubmit={handleSubmitCallback}
                className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3"
              >
                <p className="font-extrabold text-slate-900">
                  Send Support / WhatsApp Callback Request
                </p>
                {cbError && (
                  <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                    {cbError}
                  </p>
                )}
                {cbSuccess && (
                  <p className="flex items-start gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    <span>{cbSuccess}</span>
                  </p>
                )}
                <input
                  type="text"
                  required
                  value={cbName}
                  onChange={(e) => setCbName(e.target.value)}
                  placeholder="Your Name / Store Name"
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <input
                  type="tel"
                  required
                  value={cbPhone}
                  onChange={(e) => setCbPhone(e.target.value)}
                  placeholder="WhatsApp / Mobile Number"
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <textarea
                  rows={2}
                  required
                  value={cbMsg}
                  onChange={(e) => setCbMsg(e.target.value)}
                  placeholder="How can ReconMart Support help you?"
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={cbSending}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {cbSending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Send to Support Team</span>
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Floating Launcher Buttons */}
      <div className="pointer-events-auto flex items-center gap-2">
        {whatsappDigits ? (
          <a
            href={buildWhatsappUrl()}
            target="_blank"
            rel="noreferrer"
            title="Chat with ReconMart on WhatsApp"
            className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-lg ring-2 ring-white transition hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" />
            <span className="hidden sm:inline">WhatsApp</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              setActiveMode("whatsapp");
              setOpen(true);
            }}
            title="WhatsApp & Support Team"
            className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-lg ring-2 ring-white transition hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" />
            <span className="hidden sm:inline">WhatsApp</span>
          </button>
        )}

        {aiEnabled && (
          <button
            type="button"
            onClick={() => {
              if (open && activeMode === "ai") {
                setOpen(false);
              } else {
                setActiveMode("ai");
                setOpen(true);
              }
            }}
            className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg ring-2 ring-white transition hover:bg-slate-800"
          >
            <Sparkles className="h-4 w-4 text-emerald-300" />
            <span>{open && activeMode === "ai" ? "Close AI" : "AI Support"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
