import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownAZ,
  ArrowUpDown,
  ArrowUpZA,
  Award,
  BadgeCheck,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  HelpCircle,
  Home,
  LayoutGrid,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Pill,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Syringe,
  Table2,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { PharmacistAvatar } from "./PharmacistAvatar";
import { StoreLogo } from "./StoreLogo";
import {
  MEDICINE_CATEGORIES,
  formatCurrencyINR,
  formatDateShortIST,
  formatExpiryDate,
  formatTimestampIST,
  isImageUrl,
} from "../data/sampleData";
import { getPublicBaseUrl } from "../lib/supabase";
import { downloadPublicStoreMedicines } from "../services/pharmacyService";

const ITEMS_PER_PAGE = 10;

const QUICK_SALTS = ["Paracetamol", "Amoxycillin", "Pantoprazole", "Telmisartan"];

function getDosageBadge(brandName) {
  const lower = brandName.toLowerCase();
  if (lower.includes("injection") || lower.includes("vial") || lower.includes("penfill")) {
    return { label: "Injection", Icon: Syringe, tone: "bg-sky-50 text-sky-700 border-sky-200" };
  }
  if (lower.includes("inhaler")) {
    return { label: "Inhaler", Icon: FlaskConical, tone: "bg-teal-50 text-teal-700 border-teal-200" };
  }
  return {
    label: lower.includes("capsule") ? "Capsule" : "Tablet",
    Icon: Pill,
    tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
}

function MedicineBottleGraphic() {
  return (
    <svg
      viewBox="0 0 130 110"
      className="h-24 w-28 shrink-0 drop-shadow-xs sm:h-28 sm:w-32"
      aria-hidden="true"
    >
      {/* Soft backdrop glow */}
      <circle cx="65" cy="58" r="44" fill="#d1fae5" fillOpacity="0.6" />
      {/* Medicine Bottle */}
      <rect x="42" y="14" width="32" height="11" rx="3" fill="#047857" />
      <rect x="46" y="25" width="24" height="6" fill="#065f46" />
      <rect
        x="36"
        y="30"
        width="44"
        height="58"
        rx="10"
        fill="#10b981"
        stroke="#047857"
        strokeWidth="2"
      />
      {/* Bottle Label with Cross */}
      <rect x="41" y="42" width="34" height="32" rx="5" fill="#ffffff" />
      <rect x="55" y="49" width="6" height="18" rx="1.5" fill="#059669" />
      <rect x="49" y="55" width="18" height="6" rx="1.5" fill="#059669" />
      {/* Blister Strip on Right */}
      <g transform="translate(76 48) rotate(12)">
        <rect
          x="0"
          y="0"
          width="36"
          height="46"
          rx="6"
          fill="#f8fafc"
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />
        <circle cx="11" cy="12" r="5" fill="#d1fae5" stroke="#34d399" strokeWidth="1" />
        <circle cx="25" cy="12" r="5" fill="#d1fae5" stroke="#34d399" strokeWidth="1" />
        <circle cx="11" cy="25" r="5" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
        <circle cx="25" cy="25" r="5" fill="#d1fae5" stroke="#34d399" strokeWidth="1" />
        <circle cx="11" cy="38" r="5" fill="#d1fae5" stroke="#34d399" strokeWidth="1" />
        <circle cx="25" cy="38" r="5" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
      </g>
      {/* Loose Capsule */}
      <g transform="translate(22 76) rotate(-25)">
        <rect x="0" y="0" width="22" height="10" rx="5" fill="#ffffff" stroke="#059669" strokeWidth="1.5" />
        <path d="M11 0 H17 A5 5 0 0 1 17 10 H11 Z" fill="#059669" />
      </g>
    </svg>
  );
}

function DocumentPhotoPreview({ url, alt, compact = false }) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [url]);

  if (!url) return null;
  const showImage = isImageUrl(url) && !imgFailed;

  if (!showImage) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-50"
      >
        <span className="inline-flex items-center gap-2 truncate">
          <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span className="truncate">{alt}</span>
        </span>
        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
      </a>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      title="Open full image in new tab"
      className="group mt-2.5 block overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-2xs transition-all hover:border-emerald-400 hover:shadow-sm"
    >
      <img
        src={url}
        alt={alt}
        onError={() => setImgFailed(true)}
        className={`w-full bg-slate-50 object-contain ${
          compact ? "h-28" : "max-h-56"
        }`}
      />
      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[11px] font-bold text-emerald-800 group-hover:bg-emerald-50">
        <span className="truncate">{alt}</span>
        <span className="inline-flex shrink-0 items-center gap-1">
          <span>Full View</span>
          <ExternalLink className="h-3 w-3" />
        </span>
      </div>
    </a>
  );
}

export function PublicQrView({
  store,
  lastUpdated,
  onOpenPoster,
  onSubmitRx,
  onSubmitOrder,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All Medicines");
  const [selectedManufacturer, setSelectedManufacturer] = useState("All Manufacturers");
  const [stockFilter, setStockFilter] = useState("all"); // "all" | "in_stock"
  const [sortField, setSortField] = useState("brandName");
  const [sortOrder, setSortOrder] = useState("asc"); // "asc" | "desc"
  const [catalogView, setCatalogView] = useState("table"); // "table" | "grid"
  const [currentPage, setCurrentPage] = useState(1);
  const [exportingType, setExportingType] = useState("");
  const [exportError, setExportError] = useState("");

  // Modals & Drawers
  const [certificatesOpen, setCertificatesOpen] = useState(false);
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [rxFile, setRxFile] = useState(null);
  const [rxFileName, setRxFileName] = useState("");
  const [rxPhone, setRxPhone] = useState("");
  const [rxNote, setRxNote] = useState("");
  const [rxSubmitting, setRxSubmitting] = useState(false);
  const [rxError, setRxError] = useState("");
  const [rxSubmitted, setRxSubmitted] = useState(false);

  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [orderPhone, setOrderPhone] = useState("");
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [orderPlaced, setOrderPlaced] = useState(false);

  const { pharmacist, medicines } = store;
  const publicUrl = `${getPublicBaseUrl()}/${store.slug}/home`;

  const manufacturers = useMemo(() => {
    const set = new Set(medicines.map((m) => m.manufacturerName));
    return ["All Manufacturers", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [medicines]);

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = medicines.filter((item) => {
      if (stockFilter === "in_stock" && item.stockStatus !== "Available") {
        return false;
      }
      if (selectedCategory !== "All Medicines" && item.category !== selectedCategory) {
        return false;
      }
      if (
        selectedManufacturer !== "All Manufacturers" &&
        item.manufacturerName !== selectedManufacturer
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.brandName.toLowerCase().includes(q) ||
        item.genericName.toLowerCase().includes(q) ||
        item.manufacturerName.toLowerCase().includes(q) ||
        (item.batchNumber || "").toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const dir = sortOrder === "asc" ? 1 : -1;
      if (sortField === "ptr" || sortField === "ptc" || sortField === "mrp") {
        const av = a[sortField] ?? (sortOrder === "asc" ? Number.MAX_SAFE_INTEGER : -1);
        const bv = b[sortField] ?? (sortOrder === "asc" ? Number.MAX_SAFE_INTEGER : -1);
        return (Number(av) - Number(bv)) * dir;
      }
      if (sortField === "expiryDate") {
        return String(a.expiryDate || "9999-12-31").localeCompare(
          String(b.expiryDate || "9999-12-31")
        ) * dir;
      }
      return (
        String(a[sortField] || "").localeCompare(String(b[sortField] || "")) * dir
      );
    });
  }, [
    medicines,
    searchQuery,
    stockFilter,
    selectedCategory,
    selectedManufacturer,
    sortField,
    sortOrder,
  ]);

  const handleColumnSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [
    store.slug,
    searchQuery,
    selectedCategory,
    selectedManufacturer,
    stockFilter,
    sortField,
    sortOrder,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredMedicines.length / ITEMS_PER_PAGE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const paginatedMedicines = useMemo(
    () =>
      filteredMedicines.slice(startIndex, startIndex + ITEMS_PER_PAGE),
    [filteredMedicines, startIndex]
  );

  const visiblePageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = new Set([1, totalPages, safePage - 1, safePage, safePage + 1]);
    return Array.from(pages)
      .filter((p) => p >= 1 && p <= totalPages)
      .sort((a, b) => a - b);
  }, [totalPages, safePage]);

  const handleGoToPage = (pageNum) => {
    const next = Math.max(1, Math.min(totalPages, pageNum));
    setCurrentPage(next);
    const ledgerEl = document.getElementById("price-ledger");
    if (ledgerEl) {
      ledgerEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleExportMedicines = async (format) => {
    if (exportingType || filteredMedicines.length === 0) return;
    setExportError("");
    setExportingType(format);
    try {
      await downloadPublicStoreMedicines({
        slug: store.slug,
        exportType: format,
        search: searchQuery,
        manufacturer: selectedManufacturer,
        category: selectedCategory,
        stockFilter,
        sortField,
        sortOrder,
        medicines: filteredMedicines,
      });
    } catch (err) {
      setExportError(err?.message || "Could not export medicine list.");
    } finally {
      setExportingType("");
    }
  };

  const availableCount = useMemo(
    () => medicines.filter((m) => m.stockStatus === "Available").length,
    [medicines]
  );

  const outOfStockCount = medicines.length - availableCount;

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  );

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.ptc * item.qty, 0),
    [cart]
  );

  const addToCart = (med) => {
    if (med.stockStatus !== "Available") return;
    setOrderPlaced(false);
    setCart((prev) => {
      const existing = prev.find((c) => c.id === med.id);
      if (existing) {
        return prev.map((c) =>
          c.id === med.id ? { ...c, qty: c.qty + 1 } : c
        );
      }
      return [...prev, { ...med, qty: 1 }];
    });
  };

  const removeFromCart = (id) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const handleRxSubmit = async (e) => {
    e.preventDefault();
    setRxError("");
    if (!rxPhone.trim()) {
      setRxError("Please enter your mobile number.");
      return;
    }
    setRxSubmitting(true);
    try {
      if (onSubmitRx) {
        await onSubmitRx({
          storeId: store.id,
          phone: rxPhone,
          note: rxNote,
          file: rxFile,
        });
      }
      setRxSubmitted(true);
    } catch (err) {
      setRxError(err?.message || "Could not submit prescription. Please try again.");
    } finally {
      setRxSubmitting(false);
    }
  };

  const handlePlaceOrder = async () => {
    setOrderError("");
    setOrderSubmitting(true);
    try {
      if (onSubmitOrder) {
        await onSubmitOrder({
          storeId: store.id,
          customerPhone: orderPhone,
          items: cart,
          totalPtc: cartTotal,
        });
      }
      setOrderPlaced(true);
      setCart([]);
      setOrderPhone("");
    } catch (err) {
      setOrderError(err?.message || "Failed to place order. Please try again.");
    } finally {
      setOrderSubmitting(false);
    }
  };

  const [activeNav, setActiveNav] = useState("home");

  const scrollToSection = (navId, elementId) => {
    setActiveNav(navId);
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div
      id="top-hero"
      className="min-h-screen bg-gradient-to-b from-[#eefbf5] via-[#f4faf8] to-[#f3f6f5] text-slate-900"
    >
      {/* 0. Top MedDisclose Portal Utility Bar */}
      <header className="sticky top-0 z-30 border-b border-emerald-950/10 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2">
            <img
              src="/images/reconmart-logo.png"
              alt="ReconMart — UPFSDA Compliance Portal"
              className="h-8 w-auto object-contain sm:h-9"
            />
          </Link>

          <nav
            aria-label="Portal Links"
            className="hidden items-center gap-1 text-xs font-bold text-slate-600 md:flex"
          >
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-emerald-800"
            >
              <Home className="h-3.5 w-3.5 text-emerald-700" />
              <span>Home</span>
            </Link>
            <Link
              to="/#directory"
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 hover:bg-slate-50 hover:text-emerald-800"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-slate-500" />
              <span>Directory</span>
            </Link>
            <Link
              to="/#how-it-works"
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 hover:bg-slate-50 hover:text-emerald-800"
            >
              <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
              <span>How It Works</span>
            </Link>
            <button
              type="button"
              onClick={() => setCertificatesOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 hover:bg-slate-50 hover:text-emerald-800"
            >
              <MessageCircle className="h-3.5 w-3.5 text-slate-500" />
              <span>Verify Store</span>
            </button>
          </nav>

          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-bold text-slate-800">
            <StoreLogo
              storeName={store.pharmacyName}
              logoUrl={store.storeLogoUrl}
              size="xs"
            />
            {store.hospitalLogoUrl && (
              <StoreLogo
                storeName={store.hospitalName || store.pharmacyName}
                logoUrl={store.hospitalLogoUrl}
                variant="hospital"
                size="xs"
              />
            )}
            <span className="max-w-[180px] truncate sm:max-w-[260px]">
              {store.pharmacyName}
              {store.hospitalName ? ` • ${store.hospitalName}` : ""}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6 lg:px-8">
        {/* 1. Store Identity Banner Card + 2x2 Quick Actions */}
        <section className="overflow-hidden rounded-3xl border border-emerald-200/70 bg-white shadow-sm">
          <div className="flex flex-col gap-5 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
            {/* Left Storefront Thumbnail + Store Details */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative hidden h-28 w-44 shrink-0 overflow-hidden rounded-2xl border border-emerald-100 bg-[#e6f7f0] md:block">
                <img
                  src="/images/hero-pharmacy-standee.jpg"
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent to-white/25" />
              </div>

              <div className="flex items-start gap-3.5">
                <div className="flex shrink-0 items-center gap-2">
                  <StoreLogo
                    storeName={store.pharmacyName}
                    logoUrl={store.storeLogoUrl}
                    size="lg"
                  />
                  {store.hospitalLogoUrl && (
                    <StoreLogo
                      storeName={store.hospitalName || store.pharmacyName}
                      logoUrl={store.hospitalLogoUrl}
                      variant="hospital"
                      size="lg"
                    />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                      {store.pharmacyName}
                    </h1>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-600/20">
                      {store.pharmacyType}
                    </span>
                    {store.hospitalName && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-700 px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-2xs">
                        <Building2 className="h-3 w-3 text-emerald-200" />
                        <span>Hospital: {store.hospitalName}</span>
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                      <Phone className="h-3.5 w-3.5 text-emerald-700" />
                      {store.phone}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-emerald-700" />
                      {store.timings}
                    </span>
                  </div>
                  <p className="mt-1 inline-flex items-start gap-1.5 text-xs text-slate-500">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    <span>{store.premisesAddress}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Right 2x2 Action & Sync Grid */}
            <div className="grid shrink-0 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:w-[400px]">
              <div
                title={`Last synced: ${formatTimestampIST(lastUpdated)}`}
                className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-[11px] font-bold text-emerald-950"
              >
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 shrink-0 text-emerald-700" />
                  <div className="leading-tight">
                    <div className="text-[10px] font-semibold text-emerald-800">
                      Weekly Stock Updated:
                    </div>
                    <div className="font-extrabold">
                      {formatDateShortIST(lastUpdated)}
                    </div>
                  </div>
                </div>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              </div>

              <button
                type="button"
                onClick={() => setCertificatesOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 shadow-2xs transition-colors hover:border-emerald-300 hover:bg-emerald-50/50"
              >
                <Award className="h-4 w-4 text-emerald-700" />
                <span>License &amp; Certificates</span>
              </button>

              <button
                type="button"
                onClick={() => setRxModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-emerald-800"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Rx</span>
              </button>

              <button
                type="button"
                onClick={() => setCartOpen(true)}
                aria-label="Open order cart"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#072f23] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#0b4433]"
              >
                <ShoppingCart className="h-3.5 w-3.5 text-emerald-300" />
                <span>Cart ({cartCount})</span>
              </button>
            </div>
          </div>
        </section>

        {/* Storefront Section Sub-Navbar */}
        <nav
          aria-label="Storefront Navigation Bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/70 bg-white px-3 py-2 shadow-xs sm:rounded-full sm:px-4"
        >
          <div className="flex items-center gap-1 overflow-x-auto text-xs font-bold sm:gap-2">
            <button
              type="button"
              onClick={() => scrollToSection("home", "top-hero")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors ${
                activeNav === "home"
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-800"
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("disclosure", "disclosure-cards")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors ${
                activeNav === "disclosure"
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-800"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>License &amp; Pharmacist</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("catalog", "price-ledger")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors ${
                activeNav === "catalog"
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-800"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>Stock &amp; PTR/PTC List</span>
            </button>
            <button
              type="button"
              onClick={() => setCertificatesOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
            >
              <Award className="h-3.5 w-3.5" />
              <span>Certificates</span>
            </button>
            {onOpenPoster && (
              <button
                type="button"
                onClick={onOpenPoster}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Counter QR Poster</span>
              </button>
            )}
          </div>

          <span className="hidden shrink-0 items-center gap-1.5 font-mono text-[11px] font-bold text-emerald-800 md:inline-flex">
            <Home className="h-3.5 w-3.5 text-emerald-600" />
            <span>/ {store.slug} / home</span>
          </span>
        </nav>

        {/* 2. Clinical Command Search Hero + Dark Emerald Weekly Summary */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Command Card */}
          <div className="relative overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-white via-[#effaf5] to-[#ddf5ea] p-5 shadow-xs sm:p-6 lg:col-span-7">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white/90 px-3 py-1 text-[11px] font-bold tracking-wide text-emerald-900 shadow-2xs">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  <span>UPFSDA Public Self-Disclosure • {store.fsdaOrderRef}</span>
                </div>

                <h2 className="text-xl font-extrabold leading-snug tracking-tight text-slate-900 sm:text-2xl">
                  Check Official{" "}
                  <span className="text-emerald-700">PTR &amp; PTC</span> Prices,
                  Live Stock &amp; Pharmacy Credentials
                </h2>

                <p className="max-w-xl text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                  Zero-login statutory portal. Search any medicine below to
                  inspect manufacturer name, generic salt composition, Price to
                  Retail (PTR), Price to Consumer (PTC), and live stock status.
                </p>
              </div>

              <div className="hidden sm:block">
                <MedicineBottleGraphic />
              </div>
            </div>

            {/* Pill Search Input + Search Button */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                scrollToSection("catalog", "price-ledger");
              }}
              className="mt-4 flex items-center rounded-full border border-emerald-200 bg-white p-1 shadow-xs focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/15"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-emerald-700" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by Brand Name, Generic Drug Name, Manufacturer, or Batch No..."
                  aria-label="Search by Brand Name, Generic Drug Name, Manufacturer, or Batch No"
                  className="w-full rounded-full bg-transparent py-2.5 pr-9 pl-11 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="shrink-0 rounded-full bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-2xs transition-colors hover:bg-emerald-800 sm:text-sm"
              >
                Search
              </button>
            </form>

            {/* Quick Salt Filter Pills */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-slate-500">Quick search:</span>
              {QUICK_SALTS.map((salt) => (
                <button
                  key={salt}
                  type="button"
                  onClick={() => setSearchQuery(salt)}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-white px-3 py-1 font-semibold text-slate-700 transition-colors hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800"
                >
                  <Search className="h-3 w-3 text-emerald-700" />
                  <span>{salt}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Right Summary Metrics Panel */}
          <div className="flex flex-col justify-between rounded-3xl bg-gradient-to-br from-[#062e23] via-[#0a3e30] to-[#0e513e] p-5 text-white shadow-md sm:p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-emerald-100">
                <span className="inline-flex items-center gap-2 text-sm font-extrabold text-white">
                  <BarChart3 className="h-4 w-4 text-emerald-300" />
                  <span>Weekly Disclosure Summary</span>
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-200">
                  /{store.slug}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-xs">
                  <FileText className="mx-auto mb-1 h-4 w-4 text-emerald-300" />
                  <div className="text-2xl font-extrabold tabular-nums">
                    {medicines.length}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-emerald-100">
                    Total Listed
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/20 p-3.5">
                  <Package className="mx-auto mb-1 h-4 w-4 text-emerald-300" />
                  <div className="text-2xl font-extrabold text-emerald-300 tabular-nums">
                    {availableCount}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-emerald-100">
                    In Stock
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-xs">
                  <AlertTriangle className="mx-auto mb-1 h-4 w-4 text-amber-300" />
                  <div className="text-2xl font-extrabold text-rose-300 tabular-nums">
                    {outOfStockCount}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-emerald-100">
                    Out of Stock
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/20 px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 text-emerald-200">
                  <Calendar className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Last Verified Sync:</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-bold text-white">
                  <span>{formatTimestampIST(lastUpdated)}</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                </span>
              </div>

              {onOpenPoster && (
                <button
                  type="button"
                  onClick={onOpenPoster}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-300"
                >
                  <QrCode className="h-4 w-4" />
                  <span>Open Counter QR Standee</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 3. Mandatory UPFSDA Disclosure Cards (Side-by-Side above catalog) */}
        <section
          id="disclosure-cards"
          aria-label="Mandatory UPFSDA Disclosure Cards"
          className="grid scroll-mt-20 grid-cols-1 items-stretch gap-6 lg:grid-cols-12"
        >
          {/* Card A — Drug License Details */}
          <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 bg-white p-5 shadow-xs sm:p-6 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700">
                    Mandatory Disclosure • Card A
                  </p>
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Drug License Details
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCertificatesOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3.5 py-1.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100"
              >
                <span>Inspect Certificate</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>

            <dl className="mt-5 grid flex-1 grid-cols-1 gap-x-6 gap-y-5 pr-2 pb-1 sm:grid-cols-2">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <Store className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Pharmacy Name
                  </dt>
                  <dd className="mt-1 text-sm font-extrabold leading-snug text-slate-900">
                    {store.pharmacyName}
                  </dd>
                </div>
              </div>

              {store.hospitalName && (
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 ring-1 ring-teal-200">
                    <Building2 className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Hospital Name
                    </dt>
                    <dd className="mt-1 text-sm font-extrabold leading-snug text-teal-900">
                      {store.hospitalName}
                    </dd>
                  </div>
                </div>
              )}

              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <FileCheck2 className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Drug License Number
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-extrabold leading-snug text-emerald-800 break-words">
                    {store.drugLicenseNumber}
                  </dd>
                  {store.secondDrugLicenseNumber && (
                    <dd className="mt-1 font-mono text-xs font-bold leading-snug text-emerald-700 break-words">
                      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        2nd Lic:{" "}
                      </span>
                      {store.secondDrugLicenseNumber}
                    </dd>
                  )}
                </div>
              </div>

              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <UserCheck className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    License Holder Name
                  </dt>
                  <dd className="mt-1 text-sm font-bold leading-snug text-slate-900">
                    {store.licenseHolderName}
                  </dd>
                </div>
              </div>

              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <MapPin className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Complete Premises Address
                  </dt>
                  <dd className="mt-1 text-[13px] font-medium leading-relaxed text-slate-800">
                    {store.premisesAddress}
                  </dd>
                </div>
              </div>
            </dl>

            {store.licenseDocumentUrl && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                  Uploaded Drug License Photo / Certificate
                </p>
                <DocumentPhotoPreview
                  url={store.licenseDocumentUrl}
                  alt="Drug License Certificate"
                  compact
                />
              </div>
            )}
          </div>

          {/* Card B — Appointed Pharmacist Details */}
          <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 bg-white p-5 shadow-xs sm:p-6 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700">
                    Mandatory Disclosure • Card B
                  </p>
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Appointed Pharmacist Details
                  </h2>
                </div>
              </div>
              {pharmacist.verified && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-300">
                  <BadgeCheck className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Verified Pharmacist</span>
                </span>
              )}
            </div>

            <div className="mt-5 flex flex-1 items-center gap-4 rounded-2xl border border-emerald-100 bg-[#f6fbf9] p-4 sm:p-5">
              <PharmacistAvatar
                name={pharmacist.name}
                photoUrl={pharmacist.photoUrl}
              />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-extrabold leading-snug text-slate-900">
                  {pharmacist.name}
                </h3>
                <p className="mt-0.5 text-xs font-medium text-slate-600">
                  {pharmacist.qualification}
                </p>
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-100/80 px-3 py-1 font-mono text-xs font-bold text-emerald-950 ring-1 ring-emerald-200/80">
                  <span>Reg. No:</span>
                  <span className="text-emerald-800">
                    {pharmacist.registrationNumber}
                  </span>
                </div>
                {store.hospitalName && (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-teal-800">
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{store.hospitalName}</span>
                  </p>
                )}
              </div>
            </div>

            {pharmacist.certificateUrl && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                  Uploaded Pharmacist Registration Certificate
                </p>
                <DocumentPhotoPreview
                  url={pharmacist.certificateUrl}
                  alt="Pharmacist Registration Certificate"
                  compact
                />
              </div>
            )}
          </div>
        </section>

        {/* 4. Searchable Medicine Catalog & Price List (Modern Ledger + Horizontal Split Cards) */}
        <section
          id="price-ledger"
          className="scroll-mt-20 overflow-hidden rounded-3xl border border-emerald-200/70 bg-white shadow-xs"
        >
          {/* Controls Header */}
          <div className="space-y-4 border-b border-slate-200 p-5 sm:p-6">
            {/* Title + View Switcher */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                  Weekly Medicine Stock &amp; PTR / PTC Price Ledger
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {filteredMedicines.length === 0
                    ? `Showing 0 of ${medicines.length} disclosed medicines`
                    : `Showing ${startIndex + 1}–${Math.min(
                        startIndex + ITEMS_PER_PAGE,
                        filteredMedicines.length
                      )} of ${filteredMedicines.length} disclosed medicines${
                        filteredMedicines.length !== medicines.length
                          ? ` (${medicines.length} total)`
                          : ""
                      }`}
                  {store.hospitalName ? ` • ${store.hospitalName}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(exportingType) || filteredMedicines.length === 0}
                  onClick={() => handleExportMedicines("csv")}
                  title="Download current medicine list as CSV"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 shadow-2xs transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exportingType === "csv" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-emerald-700" />
                  )}
                  <span>Download CSV</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(exportingType) || filteredMedicines.length === 0}
                  onClick={() => handleExportMedicines("xlsx")}
                  title="Download current medicine list as Excel (.xlsx)"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-900 shadow-2xs transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exportingType === "xlsx" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  )}
                  <span>Download Excel</span>
                </button>

                <div className="inline-flex self-start rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setCatalogView("table")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                      catalogView === "table"
                        ? "bg-emerald-700 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    <span>Compliance Price Table View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogView("grid")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                      catalogView === "grid"
                        ? "bg-emerald-700 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>Storefront Grid View</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Filter & Search Row */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-emerald-700" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search brand, generic, manufacturer, or batch no..."
                  aria-label="Search brand, generic, manufacturer, or batch no"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-9 pl-10 text-xs font-medium text-slate-900 transition-colors placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15 focus:outline-none sm:text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 sm:flex-nowrap lg:shrink-0">
                <select
                  aria-label="Filter by Manufacturer"
                  value={selectedManufacturer}
                  onChange={(e) => setSelectedManufacturer(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-bold text-slate-700 transition-colors focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15 focus:outline-none sm:min-w-0 sm:flex-1 lg:w-52 lg:flex-none"
                >
                  {manufacturers.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                <div
                  role="group"
                  aria-label="Stock availability filter"
                  className="inline-flex h-10 shrink-0 items-center rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold"
                >
                  <button
                    type="button"
                    onClick={() => setStockFilter("all")}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors ${
                      stockFilter === "all"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    All Medicines
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockFilter("in_stock")}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors ${
                      stockFilter === "in_stock"
                        ? "bg-emerald-700 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    In Stock Only
                  </button>
                </div>

                <div
                  role="group"
                  aria-label="Sort medicines by brand name"
                  className="inline-flex h-10 shrink-0 items-center rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSortField("brandName");
                      setSortOrder("asc");
                    }}
                    title="Sort A to Z"
                    aria-label="Sort A to Z"
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors ${
                      sortField === "brandName" && sortOrder === "asc"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <ArrowDownAZ className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">A–Z</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortField("brandName");
                      setSortOrder("desc");
                    }}
                    title="Sort Z to A"
                    aria-label="Sort Z to A"
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors ${
                      sortField === "brandName" && sortOrder === "desc"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <ArrowUpZA className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">Z–A</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Category Filter Pills (Clean wrap, no horizontal scrollbar track) */}
            <div
              role="group"
              aria-label="Filter by Medicine Category"
              className="flex flex-wrap items-center gap-2 pt-0.5"
            >
              {MEDICINE_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    selectedCategory === category
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "border border-slate-200/80 bg-slate-50 text-slate-600 hover:border-emerald-200 hover:bg-emerald-50/70 hover:text-emerald-800"
                  }`}
                >
                  {category}
                </button>
              ))}
            </div>
          </div>

          {/* Empty State */}
          {filteredMedicines.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <p className="text-sm font-bold text-slate-700">
                No matching medicines found.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try clearing your search or switching back to &ldquo;All
                Medicines&rdquo;.
              </p>
            </div>
          ) : catalogView === "grid" ? (
            /* Storefront Grid View: Sleek Horizontal-Split Clinical Cards */
            <div className="grid grid-cols-1 gap-4 p-4 sm:p-5 md:grid-cols-2">
              {paginatedMedicines.map((med) => {
                const isAvailable = med.stockStatus === "Available";
                const badge = getDosageBadge(med.brandName);
                const DosageIcon = badge.Icon;
                return (
                  <article
                    key={med.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-teal-300 hover:shadow-md"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${badge.tone}`}
                      >
                        <DosageIcon className="h-6 w-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-extrabold text-slate-900">
                            {med.brandName}
                          </h3>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              isAvailable
                                ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300"
                                : "bg-rose-100 text-rose-800 ring-1 ring-rose-300"
                            }`}
                          >
                            {med.stockStatus}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-semibold text-teal-800">
                          {med.genericName}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {med.manufacturerName}
                        </p>
                        {(med.batchNumber || med.expiryDate) && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                            {med.batchNumber && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-700 ring-1 ring-slate-200">
                                Batch: {med.batchNumber}
                              </span>
                            )}
                            {med.expiryDate && (
                              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200">
                                Exp: {formatExpiryDate(med.expiryDate)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                      <div className="flex items-center gap-4">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            PTR (Hospital)
                          </div>
                          <div className="font-mono text-sm font-bold tabular-nums text-slate-800">
                            {formatCurrencyINR(med.ptr)}
                          </div>
                        </div>
                        <div className="h-7 w-px bg-slate-200" />
                        <div>
                          <div className="text-[10px] font-bold uppercase text-teal-700">
                            PTC (Consumer)
                          </div>
                          <div className="font-mono text-sm font-extrabold tabular-nums text-teal-950">
                            {formatCurrencyINR(med.ptc)}
                          </div>
                        </div>
                        {med.mrp != null && (
                          <>
                            <div className="h-7 w-px bg-slate-200" />
                            <div>
                              <div className="text-[10px] font-bold uppercase text-slate-500">
                                MRP
                              </div>
                              <div className="font-mono text-sm font-bold tabular-nums text-slate-700">
                                {formatCurrencyINR(med.mrp)}
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => addToCart(med)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                          isAvailable
                            ? "bg-teal-700 text-white hover:bg-teal-800"
                            : "cursor-not-allowed bg-slate-100 text-slate-400"
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{isAvailable ? "Add to Order" : "Out of Stock"}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* Compliance Price Table View (Default — visible on Mobile & Desktop like ledger) */
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-emerald-200 bg-emerald-50/90 text-[11px] font-extrabold tracking-wide text-emerald-950">
                    <th className="px-3 py-3 whitespace-nowrap">S.No.</th>
                    <th className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("brandName")}
                        className="inline-flex items-center gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>Brand Name</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("manufacturerName")}
                        className="inline-flex items-center gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>Company / Manufacturer</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("genericName")}
                        className="inline-flex items-center gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>Generic / Salt</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("batchNumber")}
                        className="inline-flex items-center gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>Batch No.</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("expiryDate")}
                        className="inline-flex items-center gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>Expiry Date</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("mrp")}
                        className="inline-flex items-center justify-end gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>MRP (₹)</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("ptr")}
                        className="inline-flex items-center justify-end gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>PTR (₹)</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("ptc")}
                        className="inline-flex items-center justify-end gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>PTC (₹)</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleColumnSort("stockStatus")}
                        className="inline-flex items-center gap-1 font-extrabold hover:text-emerald-700"
                      >
                        <span>Stock</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedMedicines.map((med, idx) => {
                    const isAvailable = med.stockStatus === "Available";
                    return (
                      <tr
                        key={med.id}
                        className="transition-colors odd:bg-white even:bg-slate-50/50 hover:bg-emerald-50/40"
                      >
                        <td className="px-3 py-3.5 font-mono text-xs font-bold text-slate-500">
                          {startIndex + idx + 1}
                        </td>
                        <td className="px-3 py-3.5 text-xs font-extrabold text-emerald-950 sm:text-sm">
                          {med.brandName}
                        </td>
                        <td className="px-3 py-3.5 text-xs font-medium text-slate-700">
                          {med.manufacturerName}
                        </td>
                        <td className="px-3 py-3.5 text-xs font-semibold text-emerald-800">
                          {med.genericName}
                        </td>
                        <td className="px-3 py-3.5 font-mono text-xs font-semibold whitespace-nowrap text-slate-800">
                          {med.batchNumber || "—"}
                        </td>
                        <td className="px-3 py-3.5 text-xs font-semibold whitespace-nowrap text-slate-800">
                          {formatExpiryDate(med.expiryDate)}
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap text-slate-800 sm:text-sm">
                          {med.mrp != null ? formatCurrencyINR(med.mrp) : "—"}
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap text-slate-900 sm:text-sm">
                          {formatCurrencyINR(med.ptr)}
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono text-xs font-extrabold tabular-nums whitespace-nowrap text-emerald-900 sm:text-sm">
                          {formatCurrencyINR(med.ptc)}
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              isAvailable
                                ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300"
                                : "bg-rose-100 text-rose-800 ring-1 ring-rose-300"
                            }`}
                          >
                            {med.stockStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {exportError && (
            <div className="border-t border-rose-200 bg-rose-50 px-5 py-2.5 text-xs font-bold text-rose-700">
              {exportError}
            </div>
          )}

          {/* Pagination Footer (10 per page + Next / Previous) */}
          {filteredMedicines.length > 0 && (
            <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:px-6">
              <p className="text-xs font-semibold text-slate-600">
                Showing{" "}
                <span className="font-extrabold text-slate-900">
                  {startIndex + 1}–
                  {Math.min(startIndex + ITEMS_PER_PAGE, filteredMedicines.length)}
                </span>{" "}
                of{" "}
                <span className="font-extrabold text-slate-900">
                  {filteredMedicines.length}
                </span>{" "}
                medicines • Page{" "}
                <span className="font-extrabold text-emerald-800">{safePage}</span>{" "}
                of {totalPages}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => handleGoToPage(safePage - 1)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Previous</span>
                </button>

                {visiblePageNumbers.map((pageNum, index) => {
                  const prevPage = visiblePageNumbers[index - 1];
                  const showEllipsis = prevPage && pageNum - prevPage > 1;
                  return (
                    <React.Fragment key={pageNum}>
                      {showEllipsis && (
                        <span className="px-1 text-xs font-bold text-slate-400">
                          ...
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleGoToPage(pageNum)}
                        aria-current={pageNum === safePage ? "page" : undefined}
                        className={`min-w-[32px] rounded-xl px-2.5 py-1.5 text-xs font-extrabold transition ${
                          pageNum === safePage
                            ? "bg-emerald-700 text-white shadow-xs"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {pageNum}
                      </button>
                    </React.Fragment>
                  );
                })}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => handleGoToPage(safePage + 1)}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                >
                  <span>Next Page</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* 5. MedDisclose UP Dark Emerald Store Footer */}
      <footer className="relative mt-6 overflow-hidden bg-gradient-to-br from-[#062920] via-[#09392d] to-[#0c4a3a] text-emerald-100">
        <div className="mx-auto max-w-7xl px-4 pt-10 pb-8 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 border-b border-white/10 pb-8 sm:grid-cols-2 lg:grid-cols-12">
            {/* Store & Compliance Identity */}
            <div className="space-y-3.5 lg:col-span-4">
              <div className="flex items-center gap-2.5">
                <StoreLogo
                  storeName={store.pharmacyName}
                  logoUrl={store.storeLogoUrl}
                  size="sm"
                  className="ring-white/20"
                />
                {store.hospitalLogoUrl && (
                  <StoreLogo
                    storeName={store.hospitalName || store.pharmacyName}
                    logoUrl={store.hospitalLogoUrl}
                    variant="hospital"
                    size="sm"
                    className="ring-white/20"
                  />
                )}
                <div>
                  <h3 className="text-sm font-extrabold tracking-tight text-white sm:text-base">
                    {store.pharmacyName}
                  </h3>
                  {store.hospitalName && (
                    <p className="text-xs font-bold text-emerald-300">
                      Under Hospital: {store.hospitalName}
                    </p>
                  )}
                  <p className="text-[11px] font-medium text-emerald-200/80">
                    ReconMart • UPFSDA Compliance Portal
                  </p>
                </div>
              </div>

              <p className="flex items-start gap-2 text-xs leading-relaxed text-emerald-100/80">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>{store.premisesAddress}</span>
              </p>

              <p className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>{store.timings}</span>
              </p>

              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-950/60 px-3 py-1 text-[11px] font-bold text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>{store.fsdaOrderRef}</span>
              </div>
            </div>

            {/* Store Page Navigation */}
            <div className="space-y-3 lg:col-span-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Store Sections
              </h4>
              <ul className="space-y-2 text-xs text-emerald-100/80">
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToSection("home", "top-hero")}
                    className="hover:text-emerald-300"
                  >
                    Store Overview
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToSection("disclosure", "disclosure-cards")}
                    className="hover:text-emerald-300"
                  >
                    License &amp; Pharmacist
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToSection("catalog", "price-ledger")}
                    className="hover:text-emerald-300"
                  >
                    Stock &amp; PTR/PTC List
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setCertificatesOpen(true)}
                    className="hover:text-emerald-300"
                  >
                    Verify Certificates
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setRxModalOpen(true)}
                    className="hover:text-emerald-300"
                  >
                    Upload Prescription
                  </button>
                </li>
              </ul>
            </div>

            {/* Contact & Platform */}
            <div className="space-y-3 lg:col-span-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Contact &amp; Certificates
              </h4>
              <ul className="space-y-2.5 text-xs text-emerald-100/85">
                <li className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  <a href={`tel:${store.phone}`} className="hover:text-emerald-300">
                    {store.phone}
                  </a>
                </li>
                {store.email && (
                  <li className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    <a
                      href={`mailto:${store.email}`}
                      className="truncate hover:text-emerald-300"
                    >
                      {store.email}
                    </a>
                  </li>
                )}
                <li>
                  <button
                    type="button"
                    onClick={() => setCertificatesOpen(true)}
                    className="inline-flex items-center gap-1.5 font-bold text-emerald-300 hover:underline"
                  >
                    <Award className="h-3.5 w-3.5 shrink-0" />
                    <span>Drug License &amp; Pharmacist Certificates</span>
                  </button>
                </li>
                <li className="pt-1 text-[11px] text-emerald-200/75">
                  <Link to="/" className="font-semibold hover:text-emerald-300">
                    ReconMart Home
                  </Link>
                  {" · "}
                  <Link
                    to="/#directory"
                    className="font-semibold hover:text-emerald-300"
                  >
                    Store Directory
                  </Link>
                </li>
              </ul>
            </div>

            {/* Public Portal URL & QR */}
            <div className="space-y-3 lg:col-span-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Public Portal URL
              </h4>
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-black/20 px-3 py-2.5 font-mono text-[11px] text-emerald-200 transition-colors hover:border-emerald-300/50 hover:bg-black/30"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span className="truncate">{publicUrl}</span>
              </a>

              {onOpenPoster && (
                <button
                  type="button"
                  onClick={onOpenPoster}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-300"
                >
                  <QrCode className="h-4 w-4" />
                  <span>Open Printable Counter QR Standee</span>
                </button>
              )}

              <p className="text-[11px] text-emerald-200/75">
                Last Verified Sync: {formatTimestampIST(lastUpdated)}
              </p>
            </div>
          </div>

          {/* Bottom Legal & Compliance Bar */}
          <div className="flex flex-col items-center justify-between gap-2 pt-6 text-center text-[11px] text-emerald-200/75 sm:flex-row sm:text-left">
            <p>
              © {new Date().getFullYear()} {store.pharmacyName} • Powered by{" "}
              <Link to="/" className="font-bold text-emerald-300 hover:underline">
                ReconMart
              </Link>
            </p>
            <p>
              UPFSDA Public Self-Disclosure Portal • {store.fsdaOrderRef}
            </p>
          </div>
        </div>
      </footer>

      {/* License & Certificates Modal */}
      {certificatesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cert-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-teal-900 px-5 py-4 text-white">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-emerald-300" />
                <h3 id="cert-modal-title" className="text-sm font-extrabold">
                  Official Drug License &amp; Pharmacist Certificates
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCertificatesOpen(false)}
                aria-label="Close certificates dialog"
                className="rounded-lg p-1 text-teal-200 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm">
              <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                  Retail / Hospital Drug License Certificate
                </p>
                <p className="mt-1 text-base font-extrabold text-slate-900">
                  {store.pharmacyName}
                </p>
                {store.hospitalName && (
                  <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-bold text-teal-800">
                    <Building2 className="h-3.5 w-3.5 text-teal-700" />
                    <span>Hospital: {store.hospitalName}</span>
                  </p>
                )}
                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">License Number:</dt>
                    <dd className="font-mono font-bold text-slate-900">
                      {store.drugLicenseNumber}
                    </dd>
                  </div>
                  {store.secondDrugLicenseNumber && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Second License Number:</dt>
                      <dd className="font-mono font-bold text-slate-900">
                        {store.secondDrugLicenseNumber}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">License Holder:</dt>
                    <dd className="font-semibold text-slate-900">
                      {store.licenseHolderName}
                    </dd>
                  </div>
                  <div className="pt-1">
                    <dt className="text-slate-500">Premises Address:</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">
                      {store.premisesAddress}
                    </dd>
                  </div>
                </dl>
                {store.licenseDocumentUrl && (
                  <>
                    <DocumentPhotoPreview
                      url={store.licenseDocumentUrl}
                      alt="Drug License Certificate Photo"
                    />
                    <a
                      href={store.licenseDocumentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>View Uploaded Drug License Document</span>
                    </a>
                  </>
                )}
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Pharmacist Registration Certificate
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <BadgeCheck className="h-3 w-3" />
                    Verified
                  </span>
                </div>
                <div className="mt-2.5 flex items-center gap-3">
                  <PharmacistAvatar
                    name={pharmacist.name}
                    photoUrl={pharmacist.photoUrl}
                  />
                  <div className="text-xs">
                    <p className="text-sm font-bold text-slate-900">
                      {pharmacist.name}
                    </p>
                    <p className="text-slate-600">{pharmacist.qualification}</p>
                    <p className="mt-1 font-mono font-bold text-emerald-900">
                      Reg. No: {pharmacist.registrationNumber}
                    </p>
                  </div>
                </div>
                {pharmacist.certificateUrl && (
                  <>
                    <DocumentPhotoPreview
                      url={pharmacist.certificateUrl}
                      alt="Pharmacist Registration Certificate Photo"
                    />
                    <a
                      href={pharmacist.certificateUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>View Uploaded Pharmacist Certificate</span>
                    </a>
                  </>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setCertificatesOpen(false)}
                  className="rounded-xl bg-teal-800 px-4 py-2 text-xs font-bold text-white hover:bg-teal-900"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload Prescription Modal */}
      {rxModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-teal-700" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Upload Prescription / Quick Order
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRxModalOpen(false);
                  setRxSubmitted(false);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {rxSubmitted ? (
              <div className="py-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <p className="mt-2 text-sm font-extrabold text-slate-900">
                  Prescription Sent to {store.pharmacyName}
                  {store.hospitalName ? ` (${store.hospitalName})` : ""}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {pharmacist.name} will verify stock and share your PTR/PTC
                  bill on {rxPhone || "your mobile"}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRxModalOpen(false);
                    setRxSubmitted(false);
                    setRxError("");
                    setRxFile(null);
                    setRxFileName("");
                    setRxPhone("");
                    setRxNote("");
                  }}
                  className="mt-4 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleRxSubmit} className="mt-4 space-y-3">
                {rxError && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {rxError}
                  </p>
                )}
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-teal-400 bg-teal-50/50 px-3.5 py-3 text-xs font-semibold text-teal-900">
                  <span className="truncate">
                    {rxFileName || "Select Prescription Image / PDF"}
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-bold text-teal-800 shadow-xs">
                    Browse
                  </span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setRxFile(f);
                      setRxFileName(f?.name || "");
                    }}
                  />
                </label>

                <input
                  type="tel"
                  value={rxPhone}
                  onChange={(e) => setRxPhone(e.target.value)}
                  placeholder="Mobile Number *"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs focus:border-teal-600 focus:outline-none"
                />

                <textarea
                  rows={2}
                  value={rxNote}
                  onChange={(e) => setRxNote(e.target.value)}
                  placeholder="Medicine note or Ward / Bed details (optional)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs focus:border-teal-600 focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={rxSubmitting}
                  className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-extrabold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {rxSubmitting ? "Submitting..." : "Submit Prescription"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Order Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-teal-700" />
                <h3 className="text-base font-extrabold text-slate-900">
                  Order Cart ({cartCount})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {orderPlaced ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                  <h4 className="mt-3 text-base font-extrabold text-emerald-950">
                    Order Request Sent!
                  </h4>
                  <p className="mt-1 text-xs text-emerald-800">
                    Queued at {store.pharmacyName}
                    {store.hospitalName ? ` (${store.hospitalName})` : ""} counter under{" "}
                    {pharmacist.name}.
                  </p>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  Your cart is empty. Switch to Storefront Grid View to add
                  available medicines.
                </div>
              ) : (
                <div className="space-y-3">
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {item.brandName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.genericName}
                        </p>
                        <p className="mt-1 font-mono text-xs font-semibold text-teal-900">
                          Qty: {item.qty} × {formatCurrencyINR(item.ptc)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && !orderPlaced && (
              <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-5">
                {orderError && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {orderError}
                  </p>
                )}
                <input
                  type="tel"
                  value={orderPhone}
                  onChange={(e) => setOrderPhone(e.target.value)}
                  placeholder="Your Mobile Number (for counter pickup / ward)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
                />
                <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                  <span>Estimated Total (PTC)</span>
                  <span className="font-mono">
                    {formatCurrencyINR(cartTotal)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={orderSubmitting}
                  onClick={handlePlaceOrder}
                  className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {orderSubmitting
                    ? "Sending Order..."
                    : "Confirm Counter / Ward Order"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
