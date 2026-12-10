import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    fetchPublicStoreBySlug(slug)
      .then((data) => {
        if (!active) return;
        setStore(data);
      })
      .catch((err) => {
        if (!active) return;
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
      ? `${store.pharmacyName} (${store.hospitalName}) — MedDisclose UP`
      : `${store.pharmacyName} — MedDisclose UP`;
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
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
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
