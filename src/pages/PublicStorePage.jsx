import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  QrCode,
  ShieldBan,
} from "lucide-react";
import { BlockedSupportBox } from "../components/BlockedSupportBox";
import { PublicQrView } from "../components/PublicQrView";
import { formatTimestampIST } from "../data/sampleData";
import {
  fetchPublicStoreBySlug,
  submitPrescriptionRequest,
  submitStoreOrder,
} from "../services/pharmacyService";

export function PublicStorePage() {
  const { slug } = useParams();
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [blockedInfo, setBlockedInfo] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setBlockedInfo(null);

    fetchPublicStoreBySlug(slug)
      .then((data) => {
        if (!active) return;
        setStore(data);
      })
      .catch((err) => {
        if (!active) return;
        if (
          err?.code === "STORE_BLOCKED" ||
          err?.data?.blocked ||
          err?.status === 403
        ) {
          setBlockedInfo({
            storeName: err?.data?.store_name || "",
            slug: err?.data?.slug || slug,
            reason: err?.data?.block_reason || "",
            blockedAt: err?.data?.blocked_at || "",
            supportEmail: err?.data?.support_email || "",
            supportPhone: err?.data?.support_phone || "",
            supportWhatsapp: err?.data?.support_whatsapp || "",
            detail:
              err?.data?.detail ||
              err?.message ||
              "This store has been blocked by ReconMart Admin. Its QR code is currently disabled.",
          });
          setStore(null);
          return;
        }
        setError(err?.message || "Failed to load pharmacy disclosures.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (blockedInfo) {
      const prevTitle = document.title;
      document.title = `Blocked QR${
        blockedInfo.storeName ? ` (${blockedInfo.storeName})` : ""
      } — ReconMart`;
      return () => {
        document.title = prevTitle;
      };
    }
    if (!store) return undefined;
    const prevTitle = document.title;
    document.title = store.hospitalName
      ? `${store.pharmacyName} (${store.hospitalName}) — ReconMart`
      : `${store.pharmacyName} — ReconMart`;
    return () => {
      document.title = prevTitle;
    };
  }, [store, blockedInfo]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f3f6f5] text-slate-700">
        <Loader2 className="h-7 w-7 animate-spin text-teal-700" />
        <p className="text-xs font-bold tracking-wide uppercase">
          Loading Pharmacy Disclosure Portal...
        </p>
      </div>
    );
  }

  if (blockedInfo) {
    const blockedAtLabel = blockedInfo.blockedAt
      ? formatTimestampIST(new Date(blockedInfo.blockedAt))
      : "";
    return (
      <div className="min-h-screen bg-[#f3f6f5]">
        <header className="border-b border-slate-200 bg-white px-4 py-3">
          <div className="mx-auto flex max-w-2xl items-center justify-between">
            <Link to="/" className="inline-flex items-center">
              <img
                src="/images/reconmart-logo.png"
                alt="ReconMart"
                className="h-8 w-auto object-contain"
              />
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-rose-800">
              <ShieldBan className="h-3.5 w-3.5" />
              <span>Blocked QR</span>
            </span>
          </div>
        </header>

        <div className="flex items-center justify-center p-4 py-8">
          <div className="w-full max-w-lg rounded-3xl border-2 border-rose-200 bg-white p-6 text-center shadow-md sm:p-8">
            <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-300">
              <QrCode className="h-12 w-12" />
              <span className="absolute -right-2 -bottom-2 flex h-9 w-9 items-center justify-center rounded-xl bg-rose-700 text-white shadow-sm ring-2 ring-white">
                <ShieldBan className="h-5 w-5" />
              </span>
            </div>

            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-rose-700 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
              Blocked QR • Portal Disabled
            </span>

            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
              Blocked QR
            </h1>
            <p className="mt-1 text-sm font-bold text-rose-800">
              {blockedInfo.storeName || "This Pharmacy Store"}
              {blockedInfo.slug ? ` (/${blockedInfo.slug}/home)` : ""}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {blockedInfo.detail}
            </p>

            {(blockedInfo.reason || blockedAtLabel) && (
              <div className="mt-3 space-y-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-900">
                {blockedInfo.reason && <p>Reason: {blockedInfo.reason}</p>}
                {blockedAtLabel && (
                  <p className="text-[11px] font-semibold text-rose-700">
                    Blocked on: {blockedAtLabel}
                  </p>
                )}
              </div>
            )}

            <div className="mt-5">
              <BlockedSupportBox
                storeName={blockedInfo.storeName}
                slug={blockedInfo.slug}
                supportEmail={blockedInfo.supportEmail}
                supportPhone={blockedInfo.supportPhone}
                supportWhatsapp={blockedInfo.supportWhatsapp}
              />
            </div>

            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to ReconMart Home</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f6f5] p-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-600" />
          <h1 className="mt-3 text-lg font-extrabold text-slate-900">
            {error ? "Unable to Load Store" : "Pharmacy Not Found"}
          </h1>
          <p className="mt-1.5 text-xs text-slate-600">
            {error ||
              `No registered pharmacy found for store code "${slug}". Please verify the QR code URL.`}
          </p>
          <div className="mt-4">
            <BlockedSupportBox
              compact
              slug={slug}
              title="Need Help with This QR Code?"
              description="If this store QR code is not opening or needs assistance, contact ReconMart Support Team."
            />
          </div>
          <Link
            to="/"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Portal Home</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <PublicQrView
      store={store}
      lastUpdated={store.lastUpdated || new Date()}
      onSubmitRx={submitPrescriptionRequest}
      onSubmitOrder={submitStoreOrder}
    />
  );
}
