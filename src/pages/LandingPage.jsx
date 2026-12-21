import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Globe,
  Headphones,
  HelpCircle,
  Home,
  IndianRupee,
  LayoutGrid,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Minus,
  Package,
  PenLine,
  Phone,
  Pill,
  Play,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Store,
  TrendingUp,
  User,
  UserCheck,
  Users,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { StoreLogo } from "../components/StoreLogo";
import { RegistrationOfferPopup } from "../components/RegistrationOfferPopup";
import { fetchPublicStoreDirectory } from "../services/pharmacyService";
import {
  DEFAULT_PLATFORM_PRICING,
  DEFAULT_POPUP_CONFIG,
  fetchPublicPopup,
  fetchPublicPricing,
  fetchPublicSoftwareReleases,
} from "../services/platformAdminService";

function MedDiscloseLogo() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <img
        src="/images/reconmart-logo.png"
        alt="ReconMart — UPFSDA Compliance Portal"
        className="h-9 w-auto object-contain sm:h-10"
      />
    </Link>
  );
}

export function LandingPage() {
  const { user, isConfigured } = useAuth();
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [stores, setStores] = useState([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [pricing, setPricing] = useState(DEFAULT_PLATFORM_PRICING);
  const [softwareReleases, setSoftwareReleases] = useState([]);
  const [popupConfig, setPopupConfig] = useState(DEFAULT_POPUP_CONFIG);
  const [popupOpen, setPopupOpen] = useState(false);
  const [infoModal, setInfoModal] = useState(null); // "terms" | "privacy" | "order" | "support" | null

  useEffect(() => {
    let active = true;
    let timerId = null;

    fetchPublicStoreDirectory()
      .then((list) => {
        if (active) setStores(list);
      })
      .catch(() => {
        if (active) setStores([]);
      })
      .finally(() => {
        if (active) setLoadingDirectory(false);
      });
    fetchPublicPricing().then((cfg) => {
      if (active && cfg) setPricing(cfg);
    });
    fetchPublicSoftwareReleases().then((list) => {
      if (active && Array.isArray(list)) setSoftwareReleases(list);
    });
    fetchPublicPopup().then((cfg) => {
      if (!active || !cfg) return;
      setPopupConfig(cfg);
      if (!cfg.is_enabled) return;

      const versionKey = `reconmart_popup_dismissed_v${cfg.popup_version || 1}`;
      let alreadyDismissed = false;
      try {
        if (cfg.show_frequency === "once_per_update") {
          alreadyDismissed = localStorage.getItem(versionKey) === "1";
        } else if (cfg.show_frequency === "once_per_session") {
          alreadyDismissed = sessionStorage.getItem(versionKey) === "1";
        }
      } catch {
        alreadyDismissed = false;
      }

      if (!alreadyDismissed) {
        const delayMs = Math.max(0, Number(cfg.delay_seconds ?? 1)) * 1000;
        timerId = setTimeout(() => {
          if (active) setPopupOpen(true);
        }, delayMs);
      }
    });

    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  const handleCloseOfferPopup = () => {
    setPopupOpen(false);
    const versionKey = `reconmart_popup_dismissed_v${popupConfig?.popup_version || 1}`;
    try {
      if (popupConfig?.show_frequency === "once_per_update") {
        localStorage.setItem(versionKey, "1");
      } else if (popupConfig?.show_frequency === "once_per_session") {
        sessionStorage.setItem(versionKey, "1");
      }
    } catch {
      // Ignore storage access errors
    }
  };

  const filteredStores = useMemo(() => {
    const q = directoryQuery.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter(
      (s) =>
        s.pharmacyName.toLowerCase().includes(q) ||
        (s.hospitalName || "").toLowerCase().includes(q) ||
        s.premisesAddress.toLowerCase().includes(q) ||
        (s.drugLicenseNumber || "").toLowerCase().includes(q) ||
        (s.secondDrugLicenseNumber || "").toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.pharmacistName || "").toLowerCase().includes(q)
    );
  }, [stores, directoryQuery]);

  const handleDirectorySearchSubmit = (e) => {
    e.preventDefault();
    const el = document.getElementById("directory-results");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  return (
    <div id="top" className="min-h-screen bg-[#f6faf8] text-slate-900">
      {/* 1. SaaS Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-emerald-950/10 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <MedDiscloseLogo />

          <nav
            aria-label="Primary Navigation"
            className="hidden items-center gap-1.5 text-xs font-bold text-slate-700 lg:flex"
          >
            <a
              href="#top"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-emerald-800"
            >
              <Home className="h-3.5 w-3.5 text-emerald-700" />
              <span>Home</span>
            </a>
            <a
              href="#features"
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-emerald-800"
            >
              <Star className="h-3.5 w-3.5 text-slate-500" />
              <span>Features</span>
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-emerald-800"
            >
              <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
              <span>How It Works</span>
            </a>
            <a
              href="#pharmacy-software"
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-emerald-800"
            >
              <Receipt className="h-3.5 w-3.5 text-slate-500" />
              <span>Pharmacy Software</span>
            </a>
            <a
              href="#pricing"
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-emerald-800"
            >
              <IndianRupee className="h-3.5 w-3.5 text-slate-500" />
              <span>Pricing</span>
            </a>
            <a
              href="#directory"
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-emerald-800"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-slate-500" />
              <span>Directory</span>
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
              >
                <Store className="h-3.5 w-3.5" />
                <span>Store Admin</span>
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40"
                >
                  <User className="h-3.5 w-3.5 text-slate-600" />
                  <span>Login</span>
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-800"
                >
                  <PenLine className="h-3.5 w-3.5" />
                  <span>Register</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* 2. Hero Section with Full-Bleed UP Pharmacy & QR Standee Artwork + Floating Preview Card */}
        <section className="relative overflow-hidden bg-[#dff8f1]">
          {/* Full-bleed desktop hero background image */}
          <img
            src="/images/hero-banner-up.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-[center_bottom] lg:block"
          />

          {/* Soft left-side readability gradient covering only the left copy zone */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-[#f5fcf9]/95 via-[#f5fcf9]/70 via-35% to-transparent lg:block"
          />

          {/* Subtle bottom curved wave transition into white trust bar */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute right-0 bottom-0 left-0 z-10 h-10 w-full text-white sm:h-14"
          >
            <path
              fill="currentColor"
              d="M0,75 C320,125 660,25 1040,80 C1250,110 1370,70 1440,55 L1440,120 L0,120 Z"
            />
          </svg>

          <div className="relative z-20 mx-auto max-w-7xl px-4 pt-5 pb-10 sm:px-6 lg:px-8 lg:pt-8 lg:pb-16">
            {!isConfigured && (
              <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-amber-300/90 bg-amber-50/95 px-4 py-2 text-xs text-amber-950 shadow-xs backdrop-blur-xs">
                <Megaphone className="h-4 w-4 shrink-0 text-amber-700" />
                <p>
                  <span className="font-extrabold">Preview Mode:</span> Supabase{" "}
                  <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
                    .env
                  </code>{" "}
                  keys are not set yet. Sample stores work live; add your
                  Supabase project keys and run{" "}
                  <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
                    supabase/schema.sql
                  </code>{" "}
                  to enable live registration &amp; Store Admin login.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 items-center gap-8 lg:min-h-[370px] lg:grid-cols-12 lg:gap-4">
              {/* Left Copy Column (Left-aligned over clean left skyline) */}
              <div className="space-y-4 text-left lg:col-span-5">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/90 bg-[#daf5ea]/95 px-3.5 py-1.5 text-xs font-extrabold text-emerald-950 shadow-2xs backdrop-blur-xs">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  <span>100% Compliant with UPFSDA Order Dated 01/10/2026</span>
                </div>

                <h1 className="text-2xl font-extrabold leading-[1.18] tracking-tight text-slate-900 sm:text-3xl xl:text-[2.1rem]">
                  Apni Pharmacy &amp; Hospital ki Public Website aur Counter QR
                  Code Sirf{" "}
                  <span className="relative inline-block text-emerald-700">
                    5 Minute
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 180 14"
                      className="absolute -bottom-1.5 left-0 h-3 w-full text-emerald-600"
                      preserveAspectRatio="none"
                    >
                      <path
                        d="M3,10 Q85,2 177,8"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>{" "}
                  Mein Banayein.
                </h1>

                <ul className="space-y-2.5 pt-1 text-[13px] font-semibold text-slate-800 sm:text-sm">
                  <li className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-emerald-700 shadow-2xs ring-1 ring-emerald-200/80">
                      <Pill className="h-3.5 w-3.5" />
                    </span>
                    <span>
                      Drug License &amp; Pharmacist Photo/Reg. No. Display
                    </span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-emerald-700 shadow-2xs ring-1 ring-emerald-200/80">
                      <TrendingUp className="h-3.5 w-3.5" />
                    </span>
                    <span>
                      Weekly Stock &amp; 5-Column PTR / PTC Price List
                    </span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-emerald-700 shadow-2xs ring-1 ring-emerald-200/80">
                      <Printer className="h-3.5 w-3.5" />
                    </span>
                    <span>Ready-to-Print Counter QR Standee</span>
                  </li>
                </ul>

                <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
                  <Link
                    to="/register"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 py-3 text-xs font-extrabold text-white shadow-sm transition-all hover:bg-emerald-800 sm:text-sm"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Register Your Pharmacy</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>

                  <Link
                    to="/DEMOMEDICALSTORE/home"
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-300/90 bg-white/95 px-5 py-3 text-xs font-bold text-slate-900 shadow-xs transition-all hover:border-emerald-400 hover:bg-emerald-50/40 sm:text-sm"
                  >
                    <Play className="h-3.5 w-3.5 fill-slate-800 text-slate-800" />
                    <span>View Live Store Demo</span>
                    <ArrowRight className="h-4 w-4 text-slate-600" />
                  </Link>
                </div>
              </div>

              {/* Center Visual Window (keeps UP Map + Scan & Know More QR Standee + Pharmacy Sign visible) */}
              <div className="hidden lg:col-span-3 lg:block" aria-hidden="true" />

              {/* Mobile / Tablet Inline Artwork */}
              <div className="overflow-hidden rounded-2xl border border-emerald-200/80 bg-white/60 shadow-sm lg:hidden">
                <img
                  src="/images/hero-banner-up.png"
                  alt="UP Pharmacy Storefront with Scan & Know More QR Standee"
                  className="h-auto w-full object-cover object-right"
                />
              </div>

              {/* Right Floating Live Counter Disclosure Preview Card */}
              <div className="lg:col-span-4">
                <div className="mx-auto w-full max-w-[385px] overflow-hidden rounded-2xl border border-emerald-950/15 bg-white/95 shadow-2xl backdrop-blur-xs lg:mr-0 lg:ml-auto">
                  <div className="flex items-center justify-between bg-gradient-to-r from-[#08392c] via-[#0d4a3a] to-[#0f5844] px-4 py-2.5 text-[11px] font-bold text-white">
                    <span className="inline-flex items-center gap-1.5 text-emerald-200">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      <span className="tracking-wide uppercase">
                        Live Counter Disclosure Preview
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-emerald-100/90">
                      /YOURSTORE/home
                    </span>
                  </div>

                  <div className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-[#f6fbf9] p-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
                          <Store className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-extrabold text-slate-900">
                            DEMO MEDICAL STORE
                          </p>
                          <p className="truncate font-mono text-[11px] font-bold text-emerald-700">
                            Lic: UP-XX-20B/21B-2026-0001
                          </p>
                          <p className="truncate text-[10px] text-slate-500">
                            Pharmacist: Demo Pharmacist • UPPC/DEMO/000123
                          </p>
                        </div>
                      </div>

                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xs">
                        <QrCode className="h-7 w-7" />
                      </span>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-slate-200/80 text-[11px]">
                      <div className="grid grid-cols-4 bg-slate-50 px-3 py-2 font-extrabold text-slate-700">
                        <span className="col-span-2">Brand / Generic</span>
                        <span className="text-right">PTR</span>
                        <span className="text-right">PTC</span>
                      </div>
                      <div className="divide-y divide-slate-100 bg-white">
                        <div className="grid grid-cols-4 items-center px-3 py-2">
                          <span className="col-span-2 font-bold text-slate-800">
                            Augmentin 625 Duo
                          </span>
                          <span className="text-right font-mono text-slate-500">
                            ₹162.40
                          </span>
                          <span className="text-right font-mono font-extrabold text-emerald-700">
                            ₹201.71
                          </span>
                        </div>
                        <div className="grid grid-cols-4 items-center px-3 py-2">
                          <span className="col-span-2 font-bold text-slate-800">
                            Dolo 650 Tablet
                          </span>
                          <span className="text-right font-mono text-slate-500">
                            ₹26.80
                          </span>
                          <span className="text-right font-mono font-extrabold text-emerald-700">
                            ₹33.76
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-0.5 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-slate-500">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                        <span>Zero-login patient QR access</span>
                      </span>
                      <Link
                        to="/DEMOMEDICALSTORE/home"
                        className="font-bold text-emerald-700 hover:underline"
                      >
                        Try Demo Store →
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Trust Highlights Strip */}
        <section className="border-y border-slate-200/80 bg-white">
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-4 sm:px-6 lg:grid-cols-4 lg:px-8">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <Zap className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  Quick &amp; Easy Registration
                </p>
                <p className="text-[11px] text-slate-500">
                  Get started in minutes
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  100% UPFSDA Compliant
                </p>
                <p className="text-[11px] text-slate-500">
                  As per latest guidelines
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  Secure &amp; Reliable
                </p>
                <p className="text-[11px] text-slate-500">
                  Your data is safe with us
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <Headphones className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  Dedicated Support
                </p>
                <p className="text-[11px] text-slate-500">
                  Always here to help
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4 & 5. Public Pharmacy Directory + Mandatory Compliance Checklist (Soft Mint Wave Stage) */}
        <div className="relative overflow-hidden bg-gradient-to-b from-[#eafaf3] via-[#f5fcf9] to-white">
          {/* Subtle decorative dotted grid accents matching UI mockup */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-28 right-6 hidden h-16 w-20 opacity-35 lg:block"
            style={{
              backgroundImage:
                "radial-gradient(circle, #10b981 2px, transparent 2px)",
              backgroundSize: "12px 12px",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-10 left-6 hidden h-16 w-20 opacity-35 lg:block"
            style={{
              backgroundImage:
                "radial-gradient(circle, #10b981 2px, transparent 2px)",
              backgroundSize: "12px 12px",
            }}
          />

          {/* Decorative mint wave along bottom edge */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-14 w-full text-emerald-500/15 sm:h-20"
          >
            <path
              fill="currentColor"
              d="M0,75 C280,15 580,120 920,55 C1180,5 1340,70 1440,35 L1440,120 L0,120 Z"
            />
          </svg>

          {/* 4. Public Pharmacy Directory Bar (For Customers & Drug Inspectors) */}
          <section
            id="directory"
            className="relative z-10 mx-auto max-w-7xl px-4 pt-8 pb-6 sm:px-6 lg:px-8 lg:pt-10"
          >
            <div className="relative flex items-center justify-center">
              {/* Decorative Pharmacy Illustration on left on large screens */}
              <div className="pointer-events-none mr-4 hidden w-44 shrink-0 select-none xl:block">
                <img
                  src="/images/hero-pharmacy-standee.jpg"
                  alt=""
                  aria-hidden="true"
                  className="h-auto w-full object-contain mix-blend-multiply [mask-image:radial-gradient(ellipse_at_center,black_60%,transparent_96%)]"
                />
              </div>

              {/* Pill-shaped Search Header Bar */}
              <div className="w-full max-w-5xl rounded-3xl border border-emerald-200/80 bg-gradient-to-r from-[#dcf7eb] via-[#e8faf2] to-[#d5f4e6] p-4 shadow-sm sm:rounded-full sm:px-6 sm:py-3.5">
                <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-center gap-3.5">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-white text-emerald-700 shadow-xs">
                      <Store className="h-6 w-6" />
                    </span>
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 sm:text-[11px]">
                        Public Pharmacy Directory (For Customers &amp; Drug
                        Inspectors)
                      </p>
                      <h2 className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                        Find a Registered Pharmacy
                      </h2>
                    </div>
                  </div>

                  <form
                    onSubmit={handleDirectorySearchSubmit}
                    className="flex w-full items-center rounded-full border border-emerald-200/90 bg-white p-1 shadow-xs lg:max-w-md"
                  >
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-emerald-700" />
                      <input
                        type="text"
                        value={directoryQuery}
                        onChange={(e) => setDirectoryQuery(e.target.value)}
                        placeholder="Search Store Name, City, or License"
                        aria-label="Search Store Name, City, or License"
                        className="w-full rounded-full bg-transparent py-2 pr-8 pl-10 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-sm"
                      />
                      {directoryQuery && (
                        <button
                          type="button"
                          onClick={() => setDirectoryQuery("")}
                          aria-label="Clear search"
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-emerald-700 px-5 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-emerald-800 sm:text-sm"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>Search</span>
                    </button>
                  </form>
                </div>
              </div>
            </div>

            {/* Directory Results Cards */}
            <div id="directory-results" className="mx-auto mt-6 max-w-4xl">
              {loadingDirectory ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-32 animate-pulse rounded-2xl border border-emerald-100 bg-white"
                    />
                  ))}
                </div>
              ) : filteredStores.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-emerald-200 bg-white/90 p-6 text-center text-xs text-slate-500 shadow-2xs">
                  {stores.length === 0 ? (
                    <>
                      No pharmacies registered in your database yet.{" "}
                      <Link
                        to="/register"
                        className="font-bold text-emerald-700 underline"
                      >
                        Register your pharmacy
                      </Link>{" "}
                      or{" "}
                      <Link
                        to="/DEMOMEDICALSTORE/home"
                        className="font-bold text-emerald-700 underline"
                      >
                        open the live store demo
                      </Link>
                      .
                    </>
                  ) : (
                    `No registered pharmacy matched "${directoryQuery}".`
                  )}
                </div>
              ) : (
                <div
                  className={`grid grid-cols-1 gap-4 ${
                    filteredStores.length === 1
                      ? "mx-auto max-w-md"
                      : filteredStores.length === 2
                      ? "md:grid-cols-2"
                      : "md:grid-cols-2 lg:grid-cols-3"
                  }`}
                >
                  {filteredStores.map((s) => (
                    <Link
                      key={s.id}
                      to={`/${s.slug}/home`}
                      className="group flex flex-col justify-between rounded-2xl border border-emerald-200/70 border-b-[3px] border-b-emerald-500/80 bg-white p-5 shadow-md shadow-emerald-950/5 transition-all hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-lg"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 font-mono text-[11px] font-bold text-emerald-800">
                            <Store className="h-3.5 w-3.5 text-emerald-700" />
                            <span>/{s.slug}/home</span>
                          </span>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-700 group-hover:text-white">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        <div className="mt-3 flex items-center gap-3">
                          {(s.storeLogoUrl || s.hospitalLogoUrl) && (
                            <div className="flex shrink-0 items-center gap-1.5">
                              {s.storeLogoUrl && (
                                <StoreLogo
                                  storeName={s.pharmacyName}
                                  logoUrl={s.storeLogoUrl}
                                  size="sm"
                                />
                              )}
                              {s.hospitalLogoUrl && (
                                <StoreLogo
                                  storeName={s.hospitalName || s.pharmacyName}
                                  logoUrl={s.hospitalLogoUrl}
                                  variant="hospital"
                                  size="sm"
                                />
                              )}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="text-base font-extrabold tracking-tight text-slate-900 group-hover:text-emerald-800">
                              {s.pharmacyName}
                            </h3>

                            {s.hospitalName && (
                              <p className="mt-1 flex items-center gap-1.5 text-xs font-bold text-teal-800">
                                <Building2 className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                                <span className="truncate">{s.hospitalName}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {s.drugLicenseNumber && (
                          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                            <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                            <span>Lic:</span>
                            <span className="font-mono text-slate-900">
                              {s.drugLicenseNumber}
                              {s.secondDrugLicenseNumber
                                ? ` • ${s.secondDrugLicenseNumber}`
                                : ""}
                            </span>
                          </p>
                        )}
                      </div>

                      <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-slate-500">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span className="line-clamp-2">{s.premisesAddress}</span>
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 5. Mandatory Compliance Checklist */}
          <section
            id="features"
            className="relative z-10 mx-auto max-w-7xl px-4 pt-6 pb-12 sm:px-6 lg:px-8"
          >
            <div className="mb-7 text-center">
              <div className="mx-auto flex max-w-xl items-center justify-center gap-3">
                <span className="h-px flex-1 bg-emerald-200" />
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Mandatory Compliance Checklist</span>
                </span>
                <span className="h-px flex-1 bg-emerald-200" />
              </div>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.75rem]">
                Why Every Retail &amp; Hospital Pharmacy Needs This
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {/* Checklist Card 1 */}
              <div className="group flex flex-col justify-between rounded-2xl border border-emerald-100 bg-white p-5 shadow-md shadow-emerald-950/5 transition-all hover:-translate-y-0.5 hover:border-emerald-300">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70">
                      <Globe className="h-5 w-5" />
                    </span>
                    <h3 className="text-sm font-extrabold leading-snug text-slate-900 sm:text-base">
                      1. Public Website — Permanent URL &amp; Counter QR
                    </h3>
                  </div>
                  <Link
                    to="/DEMOMEDICALSTORE/home"
                    aria-label="Preview Public Website"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-700 group-hover:text-white"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>

                <p className="mt-3.5 text-xs leading-relaxed text-slate-600">
                  Get a dedicated public link (e.g.{" "}
                  <code className="font-mono font-semibold text-emerald-800">
                    /YOURSTORE/home
                  </code>
                  ) that any patient or drug inspector can open instantly by
                  scanning your counter QR code—no app or login required.
                </p>
              </div>

              {/* Checklist Card 2 */}
              <div className="group flex flex-col justify-between rounded-2xl border border-emerald-100 bg-white p-5 shadow-md shadow-emerald-950/5 transition-all hover:-translate-y-0.5 hover:border-emerald-300">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 ring-1 ring-teal-200/70">
                      <UserCheck className="h-5 w-5" />
                    </span>
                    <h3 className="text-sm font-extrabold leading-snug text-slate-900 sm:text-base">
                      2. Pharmacist &amp; License Display with Photo
                    </h3>
                  </div>
                  <Link
                    to="/register"
                    aria-label="Register License & Pharmacist"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-700 group-hover:text-white"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>

                <p className="mt-3.5 text-xs leading-relaxed text-slate-600">
                  Prominently displays Form 20B/21B Drug License number, license
                  holder name, premises address, and the appointed Registered
                  Pharmacist&apos;s photo and UP State Pharmacy Council Reg. No.
                </p>
              </div>

              {/* Checklist Card 3 */}
              <div className="group flex flex-col justify-between rounded-2xl border border-emerald-100 bg-white p-5 shadow-md shadow-emerald-950/5 transition-all hover:-translate-y-0.5 hover:border-emerald-300">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-700 ring-1 ring-sky-200/70">
                      <FileSpreadsheet className="h-5 w-5" />
                    </span>
                    <h3 className="text-sm font-extrabold leading-snug text-slate-900 sm:text-base">
                      3. PTR / PTC &amp; Weekly Stock CSV 1-Click Upload
                    </h3>
                  </div>
                  <a
                    href="#how-it-works"
                    aria-label="See How CSV Upload Works"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-700 group-hover:text-white"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </a>
                </div>

                <p className="mt-3.5 text-xs leading-relaxed text-slate-600">
                  Publish your 5-column medicine ledger (Manufacturer, Brand,
                  Generic Salt, PTR, PTC) and live stock status with automatic
                  weekly IST compliance timestamping.
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* 6. How It Works (3 Simple Steps) */}
        <section
          id="how-it-works"
          className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10"
        >
          <div className="rounded-3xl border border-emerald-950/15 bg-gradient-to-r from-[#08382c] via-[#0d4a3a] to-[#0f5b46] p-6 text-white shadow-sm sm:p-8">
            <div className="mb-6 text-center">
              <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                How It Works
              </p>
              <h2 className="mt-1 text-xl font-extrabold sm:text-2xl">
                Go Live in 3 Simple Steps
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-emerald-400 px-2.5 py-1 text-xs font-extrabold text-slate-950">
                    Step 1
                  </span>
                  <ShieldCheck className="h-5 w-5 text-emerald-300" />
                </div>
                <h3 className="mt-3 text-base font-extrabold">
                  Enter License &amp; Pharmacist
                </h3>
                <p className="mt-1.5 text-xs text-emerald-100/85">
                  Sign up with your pharmacy name, Drug License number, and
                  appointed pharmacist registration &amp; photo.
                </p>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-emerald-400 px-2.5 py-1 text-xs font-extrabold text-slate-950">
                    Step 2
                  </span>
                  <FileSpreadsheet className="h-5 w-5 text-emerald-300" />
                </div>
                <h3 className="mt-3 text-base font-extrabold">
                  Upload Stock CSV
                </h3>
                <p className="mt-1.5 text-xs text-emerald-100/85">
                  Import your weekly stock &amp; PTR/PTC price sheet via CSV or
                  add medicines right from Store Admin.
                </p>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-emerald-400 px-2.5 py-1 text-xs font-extrabold text-slate-950">
                    Step 3
                  </span>
                  <Printer className="h-5 w-5 text-emerald-300" />
                </div>
                <h3 className="mt-3 text-base font-extrabold">
                  Print Counter QR
                </h3>
                <p className="mt-1.5 text-xs text-emerald-100/85">
                  Print your bilingual A4/A5 UPFSDA counter QR standee directly
                  from Admin and display it at billing.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6B. Medical Store & Pharmacy Billing Software (Desktop POS + Mobile App) */}
        <section
          id="pharmacy-software"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
        >
          <div className="relative overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-[#ecfbf4] via-white to-[#e6f7f1] p-5 shadow-sm sm:p-8 lg:p-10">
            {/* Decorative soft emerald glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 right-16 h-72 w-72 rounded-full bg-emerald-200/40 blur-3xl"
            />

            {/* TOP HERO SPLIT: Left Copy & CTAs + Right Desktop POS Terminal Mockup */}
            <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-6">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-100/90 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-emerald-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Retail &amp; Healthcare Software</span>
                </span>

                <h2 className="text-2xl font-extrabold leading-[1.12] tracking-tight text-slate-950 sm:text-3xl lg:text-[2.25rem]">
                  Smart Offline-First{" "}
                  <span className="text-emerald-700">
                    Pharmacy Billing &amp; Inventory
                  </span>{" "}
                  Software
                </h2>

                <p className="max-w-xl text-xs leading-relaxed text-slate-600 sm:text-sm">
                  Built for modern medical stores and retail pharmacies — manage
                  fast counter billing, batch &amp; expiry tracking, GST
                  compliance, and real-time net profit even without internet
                  connectivity.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {(() => {
                    const desktopRel =
                      softwareReleases.find(
                        (r) =>
                          (r.platform === "WINDOWS_DESKTOP" ||
                            r.platform === "MAC_LINUX") &&
                          r.is_latest &&
                          r.download_url
                      ) ||
                      softwareReleases.find(
                        (r) =>
                          (r.platform === "WINDOWS_DESKTOP" ||
                            r.platform === "MAC_LINUX") &&
                          r.download_url
                      );
                    return desktopRel ? (
                      <a
                        href={desktopRel.download_url}
                        className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-800 sm:text-sm"
                      >
                        <Download className="h-4 w-4" />
                        <span>
                          Download POS Setup (v{desktopRel.version})
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </a>
                    ) : (
                      <Link
                        to={user ? "/admin" : "/register"}
                        className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-800 sm:text-sm"
                      >
                        <Zap className="h-3.5 w-3.5 fill-emerald-200 text-emerald-200" />
                        <span>
                          {user ? "Open Billing Software" : "Get Started Free"}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent("reconmart:open-support", {
                          detail: { mode: "whatsapp" },
                        })
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-full border border-emerald-700/30 bg-white px-5 py-2.5 text-xs font-extrabold text-emerald-900 shadow-2xs transition hover:border-emerald-600 hover:bg-emerald-50 sm:text-sm"
                  >
                    <Play className="h-3.5 w-3.5 fill-emerald-700 text-emerald-700" />
                    <span>Watch Demo</span>
                  </button>
                </div>
              </div>

              {/* Right Column: POS Counter Terminal Visual + Works Offline Badge */}
              <div className="relative lg:col-span-6">
                {/* Works Offline Floating Pill */}
                <div className="mb-3 flex justify-end lg:absolute lg:-top-4 lg:right-2 lg:z-20 lg:mb-0">
                  <div className="inline-flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-white/95 px-3.5 py-2 shadow-md backdrop-blur-xs">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                      <WifiOff className="h-4 w-4" />
                    </span>
                    <div className="leading-tight">
                      <p className="text-xs font-extrabold text-slate-900">
                        Works Offline
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500">
                        No Internet Required
                      </p>
                    </div>
                  </div>
                </div>

                {/* POS Screen Bezel + Stand */}
                <div className="mx-auto max-w-md">
                  <div className="rounded-2xl border-[6px] border-slate-800 bg-white p-3.5 shadow-2xl">
                    {/* Search & Window Header */}
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Search className="h-3.5 w-3.5 text-emerald-700" />
                        <span>Search Medicine...</span>
                      </span>
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                        POS READY
                      </span>
                    </div>

                    {/* POS Medicine Cart Rows matching screenshot */}
                    <div className="mt-3 divide-y divide-slate-100 text-xs">
                      {[
                        { name: "Paracetamol 500mg", price: "₹10.00", qty: 1 },
                        { name: "Amoxicillin 250mg", price: "₹45.00", qty: 3 },
                        { name: "Vitamin D3", price: "₹120.00", qty: 1 },
                      ].map((row) => (
                        <div
                          key={row.name}
                          className="flex items-center justify-between gap-2 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                              <Pill className="h-3.5 w-3.5" />
                            </span>
                            <span className="truncate font-bold text-slate-900">
                              {row.name}
                            </span>
                          </div>
                          <span className="font-mono font-bold text-slate-700">
                            {row.price}
                          </span>
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-bold text-slate-800">
                            <Minus className="h-3 w-3 text-slate-400" />
                            <span>{row.qty}</span>
                            <Plus className="h-3 w-3 text-emerald-700" />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                      <span className="text-[11px] font-bold text-slate-500">
                        GST &amp; FEFO Batch Auto-Applied
                      </span>
                      <span className="inline-flex items-center rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-extrabold text-white shadow-xs">
                        Add
                      </span>
                    </div>
                  </div>
                  {/* Stand neck + base */}
                  <div className="mx-auto h-4 w-16 bg-slate-800" />
                  <div className="mx-auto h-2.5 w-44 rounded-b-xl bg-slate-900 shadow-md" />
                </div>
              </div>
            </div>

            {/* MIDDLE: 3-Column Feature Cards matching screenshot */}
            <div className="relative mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  title: "Offline-First Reliability",
                  desc: "Continue counter billing smoothly during internet outages with local database storage, automatic Wi-Fi sync, and cloud backup.",
                  Icon: ShieldCheck,
                  iconTone: "bg-emerald-100 text-emerald-700",
                },
                {
                  title: "Zero-Loss Expiry Control (FEFO)",
                  desc: "Automatically prioritizes First-Expired-First-Out stock during billing and sends early alerts before medicines expire.",
                  Icon: Zap,
                  iconTone: "bg-amber-100 text-amber-600",
                },
                {
                  title: "True Net Profit & GST Compliance",
                  desc: "Automated Schedule H/H1/X prescription registers, item-wise GST/HSN calculation, purchase scheme tracking (e.g., 10+1), strip-to-loose tablet conversion, and real net profit analytics.",
                  Icon: BarChart3,
                  iconTone: "bg-sky-100 text-sky-700",
                },
              ].map(({ title, desc, Icon, iconTone }) => (
                <div
                  key={title}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs transition-all hover:border-emerald-300 hover:shadow-md"
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${iconTone}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 sm:text-base">
                        {title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {desc}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent("reconmart:open-support", {
                            detail: { mode: "whatsapp" },
                          })
                        )
                      }
                      aria-label={`Learn more about ${title}`}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 transition hover:bg-emerald-700 hover:text-white"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* BOTTOM SPLIT: Companion Mobile App Banner (White -> Deep Emerald) */}
            <div className="relative mt-6 overflow-hidden rounded-3xl border border-emerald-200/80 bg-white shadow-sm">
              <div className="grid grid-cols-1 items-center lg:grid-cols-12">
                {/* Left Content */}
                <div className="space-y-4 p-5 sm:p-7 lg:col-span-6">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/90 px-3 py-1 text-[11px] font-extrabold text-emerald-900">
                    <Smartphone className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Desktop POS • Android App Bundle</span>
                  </span>

                  <h3 className="text-lg font-extrabold leading-snug text-slate-950 sm:text-2xl">
                    Included Android Companion App – Your Store in Your Pocket
                  </h3>

                  <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                    Turn any smartphone into a wireless barcode scanner and live
                    owner dashboard over shop Wi-Fi—no expensive scanner hardware
                    required.
                  </p>

                  <div className="grid grid-cols-1 gap-2 text-xs font-semibold text-slate-800 sm:grid-cols-2">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      <span>
                        Wireless Barcode Scanner (scan medicine strips)
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      <span>
                        Live Owner Dashboard (daily sales, cash/UPI &amp; profit)
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      <span>Mobile Quick Billing &amp; Low-Stock Alerts</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      <span>Generic Salt Search for instant substitutes</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {(() => {
                      const androidRel =
                        softwareReleases.find(
                          (r) =>
                            r.platform === "ANDROID_MOBILE" &&
                            r.is_latest &&
                            r.download_url
                        ) ||
                        softwareReleases.find(
                          (r) =>
                            r.platform === "ANDROID_MOBILE" && r.download_url
                        );
                      return androidRel ? (
                        <a
                          href={androidRel.download_url}
                          className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>
                            Download Android APK (v{androidRel.version})
                          </span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent("reconmart:open-support", {
                                detail: { mode: "whatsapp" },
                              })
                            )
                          }
                          className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
                        >
                          <span>Learn More</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      );
                    })()}
                  </div>
                </div>

                {/* Right Emerald Half: Smartphone UI Mockup + Checkpoints */}
                <div className="flex flex-col items-center justify-between gap-5 bg-gradient-to-br from-[#0a5c44] via-[#064e3b] to-[#04372a] p-6 text-white sm:flex-row lg:col-span-6 lg:h-full">
                  {/* Smartphone UI Frame */}
                  <div className="w-56 shrink-0 rounded-[1.75rem] border-[5px] border-slate-900 bg-white p-3 text-slate-900 shadow-2xl">
                    <div className="flex items-center justify-center gap-1.5 pb-2">
                      <img
                        src="/images/reconmart-logo.png"
                        alt="ReconMart App"
                        className="h-5 w-auto object-contain"
                      />
                    </div>
                    <div className="rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 p-3 text-white">
                      <p className="text-[10px] font-semibold text-emerald-100">
                        Today&apos;s Sales
                      </p>
                      <div className="mt-0.5 flex items-baseline justify-between">
                        <span className="font-mono text-lg font-extrabold">
                          ₹24,850
                        </span>
                        <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] font-bold">
                          ↑ 12%
                        </span>
                      </div>
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-[10px] font-bold text-slate-700">
                      <div className="rounded-xl bg-emerald-50 p-2">
                        <Package className="mx-auto h-4 w-4 text-emerald-700" />
                        <span className="mt-1 block">Stock</span>
                      </div>
                      <div className="rounded-xl bg-amber-50 p-2">
                        <Bell className="mx-auto h-4 w-4 text-amber-600" />
                        <span className="mt-1 block">Alerts</span>
                      </div>
                      <div className="rounded-xl bg-sky-50 p-2">
                        <BarChart3 className="mx-auto h-4 w-4 text-sky-700" />
                        <span className="mt-1 block">Reports</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Feature Checklist */}
                  <ul className="space-y-3.5 text-xs font-bold text-emerald-50 sm:pr-2">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-300" />
                      <div>
                        <p className="font-extrabold text-white">
                          Synced over Shop Wi-Fi
                        </p>
                        <p className="text-[11px] font-medium text-emerald-200/90">
                          Offline Ready
                        </p>
                      </div>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-300" />
                      <span className="font-extrabold text-white">
                        FEFO &amp; Stock Alerts
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-300" />
                      <span className="font-extrabold text-white">
                        Auto-picked oldest batch
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Pricing & Call-to-Action Strip */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#073127] via-[#0c4a3a] to-[#0f5b47] p-5 text-white shadow-md sm:flex-row sm:items-center sm:p-6">
              <div className="space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                  One-Time Setup • Training &amp; Support Included
                </p>
                <p className="text-sm font-extrabold sm:text-base">
                  Complete Desktop POS + Mobile Scanner App starting at ₹10,000 –
                  ₹15,000{" "}
                  <span className="font-semibold text-emerald-100/90">
                    (one-time setup with training &amp; support).
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {(() => {
                  const desktopRel =
                    softwareReleases.find(
                      (r) =>
                        (r.platform === "WINDOWS_DESKTOP" ||
                          r.platform === "MAC_LINUX") &&
                        r.is_latest &&
                        r.download_url
                    ) ||
                    softwareReleases.find(
                      (r) =>
                        (r.platform === "WINDOWS_DESKTOP" ||
                          r.platform === "MAC_LINUX") &&
                        r.download_url
                    );
                  if (!desktopRel) return null;
                  return (
                    <a
                      href={desktopRel.download_url}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-300"
                    >
                      <Download className="h-4 w-4" />
                      <span>
                        Download Desktop POS (v{desktopRel.version}
                        {desktopRel.file_size_display
                          ? ` • ${desktopRel.file_size_display}`
                          : ""}
                        )
                      </span>
                    </a>
                  );
                })()}

                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("reconmart:open-support", {
                        detail: { mode: "whatsapp" },
                      })
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-emerald-950 shadow-xs transition hover:bg-emerald-50"
                >
                  <Headphones className="h-4 w-4 text-emerald-700" />
                  <span>Book a Free Demo</span>
                </button>

                {(() => {
                  const rawWa = String(
                    pricing.support_whatsapp || pricing.support_phone || ""
                  ).replace(/\D/g, "");
                  const waNum = rawWa.length === 10 ? `91${rawWa}` : rawWa;
                  const waMsg = encodeURIComponent(
                    "Hello ReconMart Team, I want a free demo of the Smart Offline-First Pharmacy Billing Software (Desktop POS + Mobile Scanner App)."
                  );
                  return waNum ? (
                    <a
                      href={`https://wa.me/${waNum}?text=${waMsg}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-emerald-400"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Chat on WhatsApp</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent("reconmart:open-support", {
                            detail: { mode: "whatsapp" },
                          })
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-emerald-400"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Chat on WhatsApp</span>
                    </button>
                  );
                })()}
              </div>
            </div>
          </div>
        </section>

        {/* 7. Simple Annual Pricing */}
        <section
          id="pricing"
          className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12"
        >
          <div className="mb-7 text-center">
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              Simple Annual Pricing
            </p>
            <h2 className="mt-1 text-xl font-extrabold text-slate-900 sm:text-2xl">
              Transparent Annual Plans for Self-Updated &amp; Managed Stock
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Self-Update Stock Plan */}
            <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                  {pricing.self_update_plan_name}
                </p>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-950">
                    ₹
                    {new Intl.NumberFormat("en-IN").format(
                      Number(pricing.self_update_annual_price ?? 4999)
                    )}
                  </span>
                  <span className="text-sm font-semibold text-slate-500">
                    / Year
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600">
                  {pricing.self_update_description}
                </p>

                <ul className="mt-6 space-y-3 text-sm font-medium text-slate-700">
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Public Compliance Website &amp; QR Code</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Pharmacist Photo, License &amp; Store Logos</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Self-Service Weekly Stock &amp; CSV/Excel Upload</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Printable Counter QR Poster</span>
                  </li>
                </ul>
              </div>

              <Link
                to="/register?plan=self"
                className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-5 py-3 text-sm font-extrabold text-emerald-900 transition-colors hover:bg-emerald-700 hover:text-white"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Auto-Sync & ReconMart Managed Plan */}
            <div className="relative flex flex-col justify-between rounded-3xl border-2 border-emerald-700 bg-white p-6 shadow-md sm:p-8">
              <span className="absolute -top-3 right-6 rounded-full bg-emerald-700 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                Auto &amp; Managed Updates
              </span>

              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                  {pricing.managed_plan_name}
                </p>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-950">
                    ₹
                    {new Intl.NumberFormat("en-IN").format(
                      Number(pricing.managed_annual_price ?? 9999)
                    )}
                  </span>
                  <span className="text-sm font-semibold text-slate-500">
                    / Year
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600">
                  {pricing.managed_description}
                </p>

                <ul className="mt-6 space-y-3 text-sm font-medium text-slate-700">
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Everything in Self-Update Plan +</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Automatic Stock &amp; Price Sync Support</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Dedicated Stock Updates Managed by Our Team</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Priority WhatsApp &amp; Compliance Support</span>
                  </li>
                </ul>
              </div>

              <Link
                to="/register?plan=managed"
                className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-emerald-800"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* 8. Full SaaS Footer Section */}
      <footer className="relative overflow-hidden bg-gradient-to-br from-[#062920] via-[#09392d] to-[#0c4a3a] text-emerald-100">
        {/* Subtle decorative wave at top of footer */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 70"
          preserveAspectRatio="none"
          className="block h-8 w-full text-[#f6faf8] sm:h-12"
        >
          <path
            fill="currentColor"
            d="M0,0 L1440,0 L1440,25 C1120,65 760,5 420,45 C220,65 80,40 0,20 Z"
          />
        </svg>

        <div className="mx-auto max-w-7xl px-4 pt-6 pb-10 sm:px-6 lg:px-8">
          {/* Pre-Footer Quick Action Banner */}
          <div className="mb-10 flex flex-col items-start justify-between gap-4 rounded-3xl border border-emerald-400/20 bg-white/10 p-6 backdrop-blur-xs md:flex-row md:items-center">
            <div className="space-y-1">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                UPFSDA Order Dated 01/10/2026
              </p>
              <h2 className="text-lg font-extrabold text-white sm:text-xl">
                Ready to Launch Your Pharmacy&apos;s Public QR Portal?
              </h2>
              <p className="text-xs text-emerald-100/80">
                Go live in 5 minutes with Drug License display, Pharmacist
                photo, weekly PTR/PTC list, and printable standee.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition-colors hover:bg-emerald-300"
              >
                <Plus className="h-4 w-4" />
                <span>Register Pharmacy</span>
              </Link>
              <Link
                to="/DEMOMEDICALSTORE/home"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
              >
                <span>View Live Demo</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* 4-Column Footer Grid */}
          <div className="grid grid-cols-1 gap-8 border-b border-white/10 pb-10 sm:grid-cols-2 lg:grid-cols-12">
            {/* Brand Column */}
            <div className="space-y-4 lg:col-span-4">
              <div className="inline-flex flex-col items-start gap-1.5">
                <div className="inline-flex rounded-xl bg-white/95 px-3 py-1.5 shadow-xs">
                  <img
                    src="/images/reconmart-logo.png"
                    alt="ReconMart"
                    className="h-8 w-auto object-contain"
                  />
                </div>
                <div className="text-[11px] font-medium text-emerald-200/80">
                  UPFSDA Compliance Portal
                </div>
              </div>

              <p className="max-w-xs text-xs leading-relaxed text-emerald-100/80">
                Dedicated self-disclosure website and counter QR platform built
                for retail medical stores and hospital in-patient pharmacies
                across Uttar Pradesh.
              </p>

              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-950/60 px-3 py-1 text-[11px] font-bold text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>UP FDA Order Dated 01/10/2026</span>
              </div>
            </div>

            {/* Platform Links */}
            <div className="space-y-3 lg:col-span-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Platform
              </h3>
              <ul className="space-y-2 text-xs text-emerald-100/80">
                <li>
                  <a href="#top" className="hover:text-emerald-300">
                    Home
                  </a>
                </li>
                <li>
                  <a href="#features" className="hover:text-emerald-300">
                    Compliance Features
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-emerald-300">
                    How It Works
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="hover:text-emerald-300">
                    Annual Pricing
                  </a>
                </li>
                <li>
                  <a href="#directory" className="hover:text-emerald-300">
                    Pharmacy Directory
                  </a>
                </li>
              </ul>
            </div>

            {/* Portals */}
            <div className="space-y-3 lg:col-span-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Pharmacies &amp; Inspectors
              </h3>
              <ul className="space-y-2 text-xs text-emerald-100/80">
                <li>
                  <Link to="/register" className="hover:text-emerald-300">
                    Register Your Pharmacy
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-emerald-300">
                    Store Admin Login
                  </Link>
                </li>
                <li>
                  <Link to="/reconmart-admin" className="hover:text-emerald-300">
                    ReconMart Platform Admin
                  </Link>
                </li>
                <li>
                  <Link
                    to="/DEMOMEDICALSTORE/home"
                    className="hover:text-emerald-300"
                  >
                    Demo Retail Store (/DEMOMEDICALSTORE)
                  </Link>
                </li>
                <li>
                  <Link
                    to="/DEMOHOSPITALPHARMACY/home"
                    className="hover:text-emerald-300"
                  >
                    Demo Hospital Store (/DEMOHOSPITALPHARMACY)
                  </Link>
                </li>
              </ul>
            </div>

            {/* Support & Contact */}
            <div className="space-y-3 lg:col-span-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Support &amp; Compliance
              </h3>
              <ul className="space-y-2.5 text-xs text-emerald-100/85">
                <li className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  <a
                    href={`mailto:${pricing.support_email || "support@reconmart.com"}`}
                    className="hover:text-emerald-300"
                  >
                    {pricing.support_email || "support@reconmart.com"}
                  </a>
                </li>
                {pricing.support_phone && (
                  <li className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    <a
                      href={`tel:${pricing.support_phone.replace(/\s+/g, "")}`}
                      className="hover:text-emerald-300"
                    >
                      {pricing.support_phone}
                    </a>
                  </li>
                )}
                <li className="flex items-center gap-2">
                  <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  <button
                    type="button"
                    onClick={() => setInfoModal("support")}
                    className="text-left font-semibold hover:text-emerald-300"
                  >
                    WhatsApp Onboarding Support
                  </button>
                </li>
                <li className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  <span>Mon–Sat, 09:00 AM – 07:00 PM IST</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Legal Bar */}
          <div className="flex flex-col items-center justify-between gap-3 pt-6 text-[11px] text-emerald-200/75 sm:flex-row">
            <p>
              © {new Date().getFullYear()} ReconMart. Public Self-Disclosure
              Portal for Pharmacies &amp; Hospitals.
            </p>
            <div className="flex flex-wrap items-center gap-5 font-semibold">
              <button
                type="button"
                onClick={() => setInfoModal("terms")}
                className="hover:text-white"
              >
                Terms of Service
              </button>
              <button
                type="button"
                onClick={() => setInfoModal("privacy")}
                className="hover:text-white"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => setInfoModal("order")}
                className="font-bold text-emerald-300 hover:underline"
              >
                UPFSDA Order Ref (01/10/2026)
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Footer Info Modal */}
      {infoModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                {infoModal === "support" &&
                  "Contact & WhatsApp Onboarding Support"}
                {infoModal === "terms" && "Terms of Service"}
                {infoModal === "privacy" && "Privacy Policy"}
                {infoModal === "order" && "UPFSDA Order Reference (01/10/2026)"}
              </h3>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 text-xs leading-relaxed text-slate-600">
              {infoModal === "support" && (
                <>
                  <p>
                    Need help uploading your Marg/Busy CSV or setting up your
                    counter QR standee?
                  </p>
                  <p className="font-bold text-slate-900">
                    Email: {pricing.support_email || "support@reconmart.com"}
                  </p>
                  {pricing.support_phone && (
                    <p className="font-bold text-slate-900">
                      Phone: {pricing.support_phone}
                    </p>
                  )}
                  <p className="font-bold text-emerald-700">
                    WhatsApp Support Hours: Mon–Sat, 09:00 AM – 07:00 PM IST
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    {(() => {
                      const rawWa = String(
                        pricing.support_whatsapp || pricing.support_phone || ""
                      ).replace(/\D/g, "");
                      const waNum = rawWa.length === 10 ? `91${rawWa}` : rawWa;
                      return waNum ? (
                        <a
                          href={`https://wa.me/${waNum}?text=${encodeURIComponent(
                            "Hello ReconMart Support Team, I need onboarding assistance."
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-800"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Chat on WhatsApp</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setInfoModal(null);
                            window.dispatchEvent(
                              new CustomEvent("reconmart:open-support", {
                                detail: { mode: "whatsapp" },
                              })
                            );
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-800"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Open WhatsApp Support</span>
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        setInfoModal(null);
                        window.dispatchEvent(
                          new CustomEvent("reconmart:open-support", {
                            detail: { mode: "ai" },
                          })
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Ask ReconMart AI</span>
                    </button>
                  </div>
                </>
              )}
              {infoModal === "terms" && (
                <p>
                  Pharmacies and hospital stores are solely responsible for the
                  accuracy of their Drug License numbers, appointed Pharmacist
                  registration details, PTR/PTC pricing, and weekly stock
                  updates published on ReconMart.
                </p>
              )}
              {infoModal === "privacy" && (
                <p>
                  Public store disclosure pages display statutory pharmacy
                  information and medicine catalogs without requiring patient
                  login. Prescription uploads and counter orders are shared
                  exclusively with the selected pharmacy.
                </p>
              )}
              {infoModal === "order" && (
                <p>
                  Built in alignment with the Uttar Pradesh Food Safety &amp;
                  Drug Administration (UPFSDA) directive dated 01/10/2026
                  requiring retail &amp; hospital pharmacies to display Drug
                  License details, pharmacist photo &amp; registration, weekly
                  stock, and PTR/PTC price lists via a public QR-accessible
                  portal.
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Admin-Managed Registration Recommendation & Offer Popup Card */}
      <RegistrationOfferPopup
        popup={popupConfig}
        open={popupOpen}
        onClose={handleCloseOfferPopup}
      />
    </div>
  );
}
