import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2, ShieldBan } from "lucide-react";
import { BlockedSupportBox } from "../components/BlockedSupportBox";
import { PublicQrView } from "../components/PublicQrView";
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
    if (!store) return undefined;
    const prevTitle = document.title;
    document.title = store.hospitalName
      ? `${store.pharmacyName} (${store.hospitalName}) — ReconMart`
      : `${store.pharmacyName} — ReconMart`;
    return () => {
      document.title = prevTitle;
    };
  }, [store]);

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
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f6f5] p-4">
        <div className="w-full max-w-md rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-sm sm:p-7">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
            <ShieldBan className="h-8 w-8" />
          </div>
          <span className="mt-4 inline-flex items-center rounded-full bg-rose-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-rose-800">
            QR Code Disabled • Store Blocked
          </span>
          <h1 className="mt-3 text-lg font-extrabold text-slate-900">
            {blockedInfo.storeName || "Store Access Blocked"}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {blockedInfo.detail}
          </p>
          {blockedInfo.reason && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-900">
              Reason: {blockedInfo.reason}
            </div>
          )}

          <div className="mt-4">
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
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to ReconMart Home</span>
          </Link>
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
