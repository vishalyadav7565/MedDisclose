import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Sparkles,
  Tag,
  X,
} from "lucide-react";

export const POPUP_THEMES = {
  emerald: {
    label: "Healthcare Emerald",
    swatch: "from-teal-700 to-emerald-600",
    card: "bg-white text-slate-900 border-emerald-200",
    header: "bg-gradient-to-r from-teal-800 via-emerald-700 to-teal-700 text-white",
    badge: "bg-amber-300 text-slate-950",
    offerBox: "border-emerald-200 bg-emerald-50 text-emerald-950",
    offerIcon: "text-emerald-700",
    coupon: "border-emerald-300 bg-white text-emerald-900",
    check: "text-emerald-600",
    subtitle: "text-slate-600",
    cta: "bg-emerald-700 text-white hover:bg-emerald-800 shadow-emerald-700/20",
    dismiss: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
  },
  gold: {
    label: "Festive Gold Offer",
    swatch: "from-amber-500 to-orange-600",
    card: "bg-white text-slate-900 border-amber-300",
    header: "bg-gradient-to-r from-amber-600 via-orange-500 to-amber-600 text-white",
    badge: "bg-slate-950 text-amber-300",
    offerBox: "border-amber-300 bg-amber-50 text-amber-950",
    offerIcon: "text-amber-600",
    coupon: "border-amber-300 bg-white text-amber-900",
    check: "text-amber-600",
    subtitle: "text-slate-600",
    cta: "bg-slate-900 text-amber-300 hover:bg-slate-800 shadow-slate-900/20",
    dismiss: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
  },
  royal: {
    label: "Clinical Royal Blue",
    swatch: "from-sky-700 to-indigo-700",
    card: "bg-white text-slate-900 border-sky-200",
    header: "bg-gradient-to-r from-sky-800 via-blue-700 to-indigo-700 text-white",
    badge: "bg-sky-200 text-slate-950",
    offerBox: "border-sky-200 bg-sky-50 text-sky-950",
    offerIcon: "text-sky-700",
    coupon: "border-sky-300 bg-white text-sky-900",
    check: "text-sky-600",
    subtitle: "text-slate-600",
    cta: "bg-blue-700 text-white hover:bg-blue-800 shadow-blue-700/20",
    dismiss: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
  },
  rose: {
    label: "Flash Offer Rose",
    swatch: "from-rose-600 to-pink-600",
    card: "bg-white text-slate-900 border-rose-200",
    header: "bg-gradient-to-r from-rose-700 via-rose-600 to-pink-600 text-white",
    badge: "bg-amber-300 text-slate-950",
    offerBox: "border-rose-200 bg-rose-50 text-rose-950",
    offerIcon: "text-rose-600",
    coupon: "border-rose-300 bg-white text-rose-900",
    check: "text-rose-600",
    subtitle: "text-slate-600",
    cta: "bg-rose-700 text-white hover:bg-rose-800 shadow-rose-700/20",
    dismiss: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
  },
  dark: {
    label: "Dark Executive Slate",
    swatch: "from-slate-900 to-emerald-900",
    card: "bg-slate-950 text-white border-emerald-500/40",
    header: "bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white border-b border-white/10",
    badge: "bg-emerald-400 text-slate-950",
    offerBox: "border-emerald-500/30 bg-emerald-950/60 text-emerald-100",
    offerIcon: "text-emerald-300",
    coupon: "border-emerald-400/50 bg-slate-900 text-emerald-300",
    check: "text-emerald-400",
    subtitle: "text-slate-300",
    cta: "bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-emerald-500/20",
    dismiss: "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800",
  },
};

const RADIUS_CLASSES = {
  sharp: "rounded-lg",
  rounded: "rounded-2xl",
  pill_soft: "rounded-3xl",
};

function resolveCtaDestination(ctaLink, couponCode) {
  const link = String(ctaLink || "/register").trim() || "/register";
  const code = String(couponCode || "").trim();
  if (code && link === "/register") {
    return `/register?offer=${encodeURIComponent(code)}`;
  }
  return link;
}

export function RegistrationOfferPopupCard({
  popup,
  onClose,
  onNavigateCta,
  previewMode = false,
  compact = false,
}) {
  const [copied, setCopied] = useState(false);

  if (!popup) return null;

  const theme = POPUP_THEMES[popup.theme_style] || POPUP_THEMES.emerald;
  const radiusClass = RADIUS_CLASSES[popup.card_radius] || RADIUS_CLASSES.rounded;

  const bullets = String(popup.highlights || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);

  const handleCopyCoupon = async () => {
    if (!popup.coupon_code) return;
    try {
      await navigator.clipboard.writeText(popup.coupon_code.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCtaClick = () => {
    if (previewMode) return;
    if (onNavigateCta) {
      onNavigateCta(resolveCtaDestination(popup.cta_link, popup.coupon_code));
    }
  };

  return (
    <div
      className={`w-full overflow-hidden border shadow-2xl ${radiusClass} ${theme.card}`}
    >
      {/* Header Banner */}
      <div className={`relative px-5 py-4 ${theme.header}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            {popup.badge_text && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider shadow-2xs ${theme.badge}`}
              >
                <Sparkles className="h-3 w-3" />
                <span>{popup.badge_text}</span>
              </span>
            )}
            <h2
              className={`font-extrabold leading-snug tracking-tight ${
                compact ? "text-base" : "text-lg sm:text-xl"
              }`}
            >
              {popup.title || "Register Your Pharmacy Today!"}
            </h2>
          </div>

          <button
            type="button"
            onClick={previewMode ? undefined : onClose}
            aria-label="Close offer popup"
            className="shrink-0 rounded-xl bg-white/15 p-1.5 text-white transition-colors hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className={`space-y-4 ${compact ? "p-4" : "p-5"}`}>
        {popup.subtitle && (
          <p className={`text-xs leading-relaxed sm:text-sm ${theme.subtitle}`}>
            {popup.subtitle}
          </p>
        )}

        {(popup.offer_highlight || popup.coupon_code) && (
          <div className={`rounded-2xl border p-3.5 ${theme.offerBox}`}>
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <Gift className={`mt-0.5 h-4 w-4 shrink-0 ${theme.offerIcon}`} />
                <p className="text-xs font-extrabold leading-snug sm:text-sm">
                  {popup.offer_highlight}
                </p>
              </div>
              {popup.coupon_code && (
                <button
                  type="button"
                  onClick={handleCopyCoupon}
                  title="Copy offer code"
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-dashed px-2.5 py-1 font-mono text-[11px] font-extrabold ${theme.coupon}`}
                >
                  <Tag className="h-3 w-3" />
                  <span>{popup.coupon_code}</span>
                  {copied ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-75" />
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {bullets.length > 0 && (
          <ul className="space-y-1.5 text-xs font-semibold">
            {bullets.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <CheckCircle2
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${theme.check}`}
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={handleCtaClick}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold shadow-md transition-all sm:text-sm ${theme.cta}`}
          >
            <span>{popup.cta_label || "Register Store Now"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          {popup.dismiss_label && (
            <button
              type="button"
              onClick={previewMode ? undefined : onClose}
              className={`inline-flex items-center justify-center rounded-xl border px-4 py-2.5 text-xs font-bold transition-colors ${theme.dismiss}`}
            >
              {popup.dismiss_label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function RegistrationOfferPopup({ popup, open, onClose }) {
  const navigate = useNavigate();

  if (!open || !popup || !popup.is_enabled) return null;

  const handleNavigateCta = (dest) => {
    onClose?.();
    if (dest.startsWith("#")) {
      const targetEl = document.getElementById(dest.slice(1));
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    if (/^https?:\/\//i.test(dest)) {
      window.open(dest, "_blank", "noopener,noreferrer");
      return;
    }
    navigate(dest);
  };

  if (popup.layout_style === "corner_card") {
    return (
      <div
        role="dialog"
        aria-label={popup.title || "Registration Offer"}
        className="fixed right-4 bottom-4 z-50 w-[calc(100%-2rem)] max-w-sm animate-in fade-in slide-in-from-bottom-4 duration-300"
      >
        <RegistrationOfferPopupCard
          popup={popup}
          onClose={onClose}
          onNavigateCta={handleNavigateCta}
          compact
        />
      </div>
    );
  }

  if (popup.layout_style === "top_spotlight") {
    return (
      <div
        role="dialog"
        aria-label={popup.title || "Registration Offer"}
        className="fixed top-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2"
      >
        <RegistrationOfferPopupCard
          popup={popup}
          onClose={onClose}
          onNavigateCta={handleNavigateCta}
        />
      </div>
    );
  }

  // Default: centered modal spotlight
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={popup.title || "Registration Offer"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="w-full max-w-lg">
        <RegistrationOfferPopupCard
          popup={popup}
          onClose={onClose}
          onNavigateCta={handleNavigateCta}
        />
      </div>
    </div>
  );
}
