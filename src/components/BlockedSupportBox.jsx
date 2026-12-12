import React, { useEffect, useState } from "react";
import { Headphones, Mail, MessageCircle, Phone } from "lucide-react";
import {
  DEFAULT_PLATFORM_PRICING,
  fetchPublicPricing,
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
  title = "Need to Reactivate This Store?",
  description = "Contact the ReconMart Support Team to resolve any compliance, license, or subscription issue and restore QR access.",
  compact = false,
}) {
  const [fallbackContact, setFallbackContact] = useState(null);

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
    "support@reconmart.in"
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

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-50 text-left ${
        compact ? "p-3.5" : "p-4"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
          <Headphones className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold text-slate-900">{title}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
            {description}
          </p>
        </div>
      </div>

      {storeRef && (
        <div className="mt-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-700">
          Reference: {storeRef}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {email && (
          <a
            href={`mailto:${email}?subject=${mailSubject}&body=${mailBody}`}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-teal-800"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>Email Support</span>
          </a>
        )}

        {waDigits && (
          <a
            href={`https://wa.me/${waDigits}?text=${waText}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-800"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span>WhatsApp Support</span>
          </a>
        )}

        {phone && (
          <a
            href={`tel:${phone.replace(/\s+/g, "")}`}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-100"
          >
            <Phone className="h-3.5 w-3.5 shrink-0 text-teal-700" />
            <span>Call {phone}</span>
          </a>
        )}
      </div>

      {email && (
        <p className="mt-2 text-center text-[11px] font-semibold text-slate-500">
          Support Email:{" "}
          <a
            href={`mailto:${email}`}
            className="font-bold text-teal-800 hover:underline"
          >
            {email}
          </a>
          {" • "}Mon–Sat, 09:00 AM – 07:00 PM IST
        </p>
      )}
    </div>
  );
}
