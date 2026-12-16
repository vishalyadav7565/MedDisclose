import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Headphones,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  Send,
} from "lucide-react";
import {
  DEFAULT_PLATFORM_PRICING,
  fetchPublicPricing,
  submitPublicSupportRequest,
} from "../services/platformAdminService";

function formatWhatsappDigits(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function BlockedSupportBox({
  storeName = "",
  slug = "",
  supportEmail = "",
  supportPhone = "",
  supportWhatsapp = "",
  title = "Contact Support Team",
  description = "This store's QR portal is currently blocked. Contact ReconMart Support Team directly to reactivate QR access.",
  compact = false,
}) {
  const [fallbackContact, setFallbackContact] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sentNotice, setSentNotice] = useState("");

  const hasExplicitContact = Boolean(
    supportEmail || supportPhone || supportWhatsapp
  );

  useEffect(() => {
    if (hasExplicitContact) return undefined;
    let active = true;
    fetchPublicPricing().then((cfg) => {
      if (active && cfg) setFallbackContact(cfg);
    });
    return () => {
      active = false;
    };
  }, [hasExplicitContact]);

  const email = (
    supportEmail ||
    fallbackContact?.support_email ||
    DEFAULT_PLATFORM_PRICING.support_email ||
    "support@reconmart.com"
  ).trim();
  const phone = (
    supportPhone ||
    fallbackContact?.support_phone ||
    ""
  ).trim();
  const whatsappRaw = (
    supportWhatsapp ||
    fallbackContact?.support_whatsapp ||
    phone
  ).trim();
  const waDigits = formatWhatsappDigits(whatsappRaw);

  const storeRef = [storeName, slug ? `Code: ${slug}` : ""]
    .filter(Boolean)
    .join(" • ");
  const mailSubject = encodeURIComponent(
    `ReconMart Store Unblock / QR Support${storeName ? ` - ${storeName}` : ""}${
      slug ? ` (${slug})` : ""
    }`
  );
  const mailBody = encodeURIComponent(
    `Hello ReconMart Support Team,\n\nPlease assist with reactivating the QR portal${
      storeRef ? ` for ${storeRef}` : ""
    }.\n\nThank you.`
  );
  const waText = encodeURIComponent(
    `Hello ReconMart Support Team, we need help reactivating the QR portal${
      storeRef ? ` (${storeRef})` : ""
    }.`
  );

  const handleSubmitSupport = async (e) => {
    e.preventDefault();
    setSendError("");
    setSentNotice("");
    if (!contactName.trim() || !contactPhone.trim() || !message.trim()) {
      setSendError("Please enter your name, mobile number, and message.");
      return;
    }
    setSending(true);
    try {
      const res = await submitPublicSupportRequest({
        store_slug: slug || "",
        store_name: storeName || "",
        contact_name: contactName.trim(),
        contact_phone: contactPhone.trim(),
        message: message.trim(),
      });
      setSentNotice(
        res?.detail ||
          "Support request sent! ReconMart Support Team will contact you shortly."
      );
      setContactName("");
      setContactPhone("");
      setMessage("");
      setFormOpen(false);
    } catch (err) {
      setSendError(err?.message || "Failed to send support request.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-50 text-left ${
        compact ? "p-3.5" : "p-4"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
          <Headphones className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold text-slate-900 sm:text-sm">
            {title}
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
            {description}
          </p>
        </div>
      </div>

      {storeRef && (
        <div className="mt-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-700">
          Store: {storeRef}
        </div>
      )}

      {sentNotice && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <span>{sentNotice}</span>
        </div>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setFormOpen((prev) => !prev)}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-extrabold text-white hover:bg-slate-800 sm:col-span-2"
        >
          <Headphones className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span>
            {formOpen
              ? "Hide Support Message Form"
              : "Contact Support Team (Send Message)"}
          </span>
        </button>

        {waDigits && (
          <a
            href={`https://wa.me/${waDigits}?text=${waText}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-800"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span>WhatsApp Support</span>
          </a>
        )}

        {phone && (
          <a
            href={`tel:${phone.replace(/\s+/g, "")}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-100"
          >
            <Phone className="h-3.5 w-3.5 shrink-0 text-teal-700" />
            <span>Call {phone}</span>
          </a>
        )}

        {email && (
          <a
            href={`mailto:${email}?subject=${mailSubject}&body=${mailBody}`}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-teal-800 ${
              !waDigits && !phone ? "sm:col-span-2" : ""
            }`}
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>Email Support</span>
          </a>
        )}
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmitSupport}
          className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs"
        >
          {sendError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-800">
              {sendError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Your Name *"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            <input
              type="tel"
              required
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="Mobile Number *"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
          <textarea
            rows={2}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write your query or request to unblock this store QR..."
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Submit to Support Team</span>
          </button>
        </form>
      )}

      {email && (
        <p className="mt-2.5 text-center text-[11px] font-semibold text-slate-500">
          Support Team:{" "}
          <a
            href={`mailto:${email}`}
            className="font-bold text-teal-800 hover:underline"
          >
            {email}
          </a>
          {phone ? ` • ${phone}` : ""}
          {" • "}Mon–Sat, 09:00 AM – 07:00 PM IST
        </p>
      )}
    </div>
  );
}
