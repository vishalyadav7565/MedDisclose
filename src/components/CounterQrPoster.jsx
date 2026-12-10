import React, { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  CheckCircle2,
  Download,
  Loader2,
  Mail,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { StoreLogo } from "./StoreLogo";
import { getPublicBaseUrl } from "../lib/supabase";

export function CounterQrPoster({
  store,
  onRegenerateQr,
  onSendPortalEmail,
}) {
  const [posterSize, setPosterSize] = useState("A4"); // "A4" | "A5"
  const [sendingEmail, setSendingEmail] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const qrWrapperRef = useRef(null);

  const qrUrl = `${getPublicBaseUrl()}/${store.slug}/home`;
  const qrLogoUrl = store.storeLogoUrl || store.hospitalLogoUrl || "";
  const qrSize = posterSize === "A5" ? 180 : 228;
  const qrLogoSize = Math.round(qrSize * 0.22);
  const { pharmacist } = store;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadQrPng = () => {
    if (store.qrCodeUrl) {
      const a = document.createElement("a");
      a.href = store.qrCodeUrl;
      a.download = `${store.slug}_counter_qr.png`;
      a.target = "_blank";
      a.rel = "noreferrer";
      a.click();
      return;
    }
    const svg = qrWrapperRef.current?.querySelector("svg");
    if (!svg) return;
    const svgClone = svg.cloneNode(true);
    svgClone.querySelectorAll("image").forEach((el) => el.remove());
    const svgData = new XMLSerializer().serializeToString(svgClone);
    const canvas = document.createElement("canvas");
    const size = 512;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const triggerDownload = () => {
      const pngUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = pngUrl;
      link.download = `${store.slug}_counter_qr.png`;
      link.click();
    };
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 24, 24, size - 48, size - 48);
      if (!qrLogoUrl) {
        triggerDownload();
        return;
      }
      const logoImg = new Image();
      logoImg.crossOrigin = "anonymous";
      logoImg.onload = () => {
        const maxLogo = Math.round((size - 48) * 0.22);
        const pad = 8;
        const box = maxLogo + pad * 2;
        const boxPos = (size - box) / 2;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(boxPos, boxPos, box, box);
        ctx.drawImage(logoImg, boxPos + pad, boxPos + pad, maxLogo, maxLogo);
        triggerDownload();
      };
      logoImg.onerror = () => triggerDownload();
      logoImg.src = qrLogoUrl;
    };
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgData)))}`;
  };

  const handleEmailQr = async () => {
    if (!onSendPortalEmail) return;
    setSendingEmail(true);
    setStatusMsg("");
    try {
      const res = await onSendPortalEmail();
      setStatusMsg(res?.detail || "QR Code & Backpanel link emailed!");
    } catch (err) {
      setStatusMsg(err?.message || "Could not send email.");
    } finally {
      setSendingEmail(false);
    }
  };

  const handleRegen = async () => {
    if (!onRegenerateQr) return;
    setRegenerating(true);
    setStatusMsg("");
    try {
      await onRegenerateQr();
      setStatusMsg("Counter QR Code regenerated on server.");
    } catch (err) {
      setStatusMsg(err?.message || "Could not regenerate QR.");
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-3 py-4 sm:px-6 sm:py-6">
      {/* Poster Controls (Hidden when printing) */}
      <div className="no-print mb-5 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Printable Counter QR Standee / Poster (A4 / A5)
            </h2>
            <p className="text-xs text-slate-500">
              Points directly to <span className="font-mono">{qrUrl}</span> •{" "}
              {store.fsdaOrderRef}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setPosterSize("A4")}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  posterSize === "A4"
                    ? "bg-teal-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                A4 Poster
              </button>
              <button
                type="button"
                onClick={() => setPosterSize("A5")}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  posterSize === "A5"
                    ? "bg-teal-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                A5 Standee
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadQrPng}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download QR PNG</span>
            </button>

            {onRegenerateQr && (
              <button
                type="button"
                disabled={regenerating}
                onClick={handleRegen}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`}
                />
                <span>Generate QR</span>
              </button>
            )}

            {onSendPortalEmail && (
              <button
                type="button"
                disabled={sendingEmail}
                onClick={handleEmailQr}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {sendingEmail ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mail className="h-3.5 w-3.5" />
                )}
                <span>Email QR &amp; Link</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-slate-800"
            >
              <Printer className="h-4 w-4 text-emerald-300" />
              <span>Print Standee</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Printable Poster Canvas */}
      <div
        className={`print-only-poster mx-auto overflow-hidden rounded-3xl border-2 border-slate-900 bg-white shadow-lg transition-all ${
          posterSize === "A5" ? "max-w-md" : "max-w-2xl"
        }`}
      >
        {/* Top Official Header Strip */}
        <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-teal-800 px-5 py-4 text-center text-white sm:px-8 sm:py-5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-white/25">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>UPFSDA Public Self-Disclosure Portal</span>
          </div>
          {(store.storeLogoUrl || store.hospitalLogoUrl) && (
            <div className="mt-3 flex items-center justify-center gap-3">
              {store.storeLogoUrl && (
                <StoreLogo
                  storeName={store.pharmacyName}
                  logoUrl={store.storeLogoUrl}
                  size="md"
                  className="ring-white/30"
                />
              )}
              {store.hospitalLogoUrl && (
                <StoreLogo
                  storeName={store.hospitalName || store.pharmacyName}
                  logoUrl={store.hospitalLogoUrl}
                  variant="hospital"
                  size="md"
                  className="ring-white/30"
                />
              )}
            </div>
          )}
          <h1
            className={`mt-2.5 font-extrabold tracking-tight text-white ${
              posterSize === "A5" ? "text-xl" : "text-2xl sm:text-3xl"
            }`}
          >
            {store.pharmacyName}
          </h1>
          {store.hospitalName && (
            <p className="mt-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-0.5 text-xs font-extrabold text-emerald-200 ring-1 ring-emerald-300/30 sm:text-sm">
              Hospital: {store.hospitalName}
            </p>
          )}
          <p className="mt-1 text-xs font-medium text-teal-100">
            {store.pharmacyType} • {store.fsdaOrderRef}
          </p>
        </div>

        {/* License Number Highlight Bar */}
        <div className="border-b-2 border-slate-200 bg-teal-50 px-5 py-3 text-center">
          <span className="text-[11px] font-bold uppercase tracking-wider text-teal-900">
            Drug License No. / औषधि लाइसेंस संख्या:{" "}
          </span>
          <span className="font-mono text-sm font-extrabold text-slate-950 sm:text-base">
            {store.drugLicenseNumber}
            {store.secondDrugLicenseNumber ? ` • ${store.secondDrugLicenseNumber}` : ""}
          </span>
        </div>

        {/* Center QR Code Block */}
        <div className="px-5 py-6 text-center sm:px-8">
          <div
            ref={qrWrapperRef}
            className="mx-auto inline-flex flex-col items-center rounded-2xl border-2 border-teal-800 bg-white p-4 shadow-xs"
          >
            <QRCodeSVG
              value={qrUrl}
              size={qrSize}
              level="H"
              includeMargin={false}
              bgColor="#ffffff"
              fgColor="#0f172a"
              imageSettings={
                qrLogoUrl
                  ? {
                      src: qrLogoUrl,
                      height: qrLogoSize,
                      width: qrLogoSize,
                      excavate: true,
                    }
                  : undefined
              }
            />
            <a
              href={qrUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-teal-50 hover:text-teal-900"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0 text-teal-800" />
              <span className="break-all font-mono">{qrUrl}</span>
            </a>
          </div>

          {/* Bilingual Scan Headline */}
          <div className="mt-5 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide text-slate-900 sm:text-base">
              <Smartphone className="h-4 w-4 text-teal-700" />
              <span>Scan QR Code to View Official Pharmacy Disclosures</span>
            </div>
            <p className="text-sm font-bold text-slate-800 sm:text-base">
              लाइसेंस विवरण, फार्मासिस्ट फोटो/पंजीकरण संख्या, साप्ताहिक स्टॉक और
              PTR/PTC मूल्य सूची देखने के लिए QR कोड स्कैन करें
            </p>
          </div>

          {/* Bilingual 4-Point Disclosure Checklist */}
          <div
            className={`mt-5 grid gap-2.5 text-left ${
              posterSize === "A5" ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
            }`}
          >
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Drug License &amp; Holder Details
                </p>
                <p className="text-xs text-slate-600">
                  औषधि लाइसेंस एवं लाइसेंस धारक का विवरण
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Pharmacist Photo &amp; Reg. No.
                </p>
                <p className="text-xs text-slate-600">
                  पंजीकृत फार्मासिस्ट का फोटो एवं पंजीकरण संख्या
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Weekly Medicine Stock Availability
                </p>
                <p className="text-xs text-slate-600">
                  साप्ताहिक दवा स्टॉक की उपलब्धता
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Transparent PTR &amp; PTC Price List
                </p>
                <p className="text-xs text-slate-600">
                  अधिकृत PTR और उपभोक्ता मूल्य (PTC) सूची
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Poster Footer */}
        <div className="border-t border-slate-200 bg-slate-100 px-5 py-3 text-center text-[11px] text-slate-600 sm:px-8">
          <p className="font-bold text-slate-800">
            Appointed Pharmacist: {pharmacist.name} (Reg. No.:{" "}
            {pharmacist.registrationNumber})
          </p>
          <p className="mt-0.5">{store.premisesAddress}</p>
        </div>
      </div>
    </div>
  );
}
