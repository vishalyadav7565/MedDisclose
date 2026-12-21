import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  Gift,
  HardDriveDownload,
  Headphones,
  IndianRupee,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Package,
  Palette,
  Phone,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { PharmacistAvatar } from "../components/PharmacistAvatar";
import { SuperAdminOcrPanel } from "../components/SuperAdminOcrPanel";
import { SuperAdminSoftwarePanel } from "../components/SuperAdminSoftwarePanel";
import {
  POPUP_THEMES,
  RegistrationOfferPopupCard,
} from "../components/RegistrationOfferPopup";
import { StoreLogo } from "../components/StoreLogo";
import { formatTimestampIST, isImageUrl } from "../data/sampleData";
import {
  DEFAULT_PLATFORM_PRICING,
  DEFAULT_POPUP_CONFIG,
  deletePlatformPharmacy,
  fetchPlatformOverview,
  fetchPlatformPharmacies,
  fetchPlatformPharmacyDetail,
  fetchPlatformSupportRequests,
  regeneratePlatformPharmacyQr,
  sendPlatformBroadcastEmail,
  sendPlatformPharmacyEmail,
  updatePlatformPharmacy,
  updatePlatformPopup,
  updatePlatformPricing,
  updatePlatformSupportRequest,
} from "../services/platformAdminService";

function formatInrNum(val) {
  return new Intl.NumberFormat("en-IN").format(Number(val ?? 0));
}

function formatDateTime(val) {
  if (!val) return "Never";
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return String(val);
  return formatTimestampIST(dt);
}

export function MedDiscloseAdminPage() {
  const { user, loading: authLoading, isConfigured, signIn, signOut } = useAuth();

  // Login form state when unauthenticated
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");

  // Platform data state
  const [overview, setOverview] = useState(null);
  const [pharmacies, setPharmacies] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [pageError, setPageError] = useState("");
  const [toast, setToast] = useState("");

  // Filters & tabs
  const [activeTab, setActiveTab] = useState("stores"); // "stores" | "logs"
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // "all" | "true" | "false"
  const [typeFilter, setTypeFilter] = useState("all"); // "all" | "RETAIL" | "HOSPITAL"
  const [planFilter, setPlanFilter] = useState("all");
  const [complianceFilter, setComplianceFilter] = useState("all"); // "all" | "compliant" | "overdue"

  // Row action busy tracking
  const [busyStoreId, setBusyStoreId] = useState(null);
  const [blockTarget, setBlockTarget] = useState(null);
  const [blockReasonInput, setBlockReasonInput] = useState("");

  // Inspect / Edit Modal state
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editDraft, setEditDraft] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [modalActionBusy, setModalActionBusy] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Platform Annual Pricing editor state
  const [pricingDraft, setPricingDraft] = useState(DEFAULT_PLATFORM_PRICING);
  const [savingPricing, setSavingPricing] = useState(false);

  // Registration Offer Popup & Style editor state
  const [popupDraft, setPopupDraft] = useState(DEFAULT_POPUP_CONFIG);
  const [savingPopup, setSavingPopup] = useState(false);

  // Blocked QR Support Requests state
  const [supportRequests, setSupportRequests] = useState([]);
  const [busyTicketId, setBusyTicketId] = useState(null);

  // Admin Email Center (Broadcast / Custom Info Mail) state
  const [emailDraft, setEmailDraft] = useState({
    audience: "all",
    pharmacy_id: "",
    subject: "",
    message: "",
    include_store_links: true,
    attach_qr: false,
  });
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState(null);
  const [broadcastError, setBroadcastError] = useState("");
  const [ocrPharmacyId, setOcrPharmacyId] = useState("");

  const planLabels = useMemo(
    () => ({
      TRIAL: "Free Trial",
      RETAIL_ANNUAL: `Self-Update ₹${formatInrNum(
        pricingDraft.self_update_annual_price ?? 4999
      )}/yr`,
      HOSPITAL_ANNUAL: `Auto / Managed ₹${formatInrNum(
        pricingDraft.managed_annual_price ?? 9999
      )}/yr`,
    }),
    [pricingDraft.self_update_annual_price, pricingDraft.managed_annual_price]
  );

  const loadPlatformData = useCallback(async () => {
    setLoadingData(true);
    setPageError("");
    setAccessDenied(false);
    try {
      const [ov, list, tickets] = await Promise.all([
        fetchPlatformOverview(),
        fetchPlatformPharmacies({
          search: searchQuery,
          is_active: statusFilter,
          pharmacy_type: typeFilter,
          plan_type: planFilter,
          compliance: complianceFilter,
        }),
        fetchPlatformSupportRequests().catch(() => []),
      ]);
      setOverview(ov);
      if (ov?.pricing) {
        setPricingDraft({ ...DEFAULT_PLATFORM_PRICING, ...ov.pricing });
      }
      if (ov?.popup) {
        setPopupDraft({ ...DEFAULT_POPUP_CONFIG, ...ov.popup });
      }
      setPharmacies(list);
      setSupportRequests(Array.isArray(tickets) ? tickets : []);
    } catch (err) {
      const msg = err?.message || "Failed to load ReconMart Platform Admin.";
      if (
        msg.toLowerCase().includes("superuser") ||
        msg.toLowerCase().includes("staff") ||
        msg.toLowerCase().includes("permission") ||
        msg.includes("403")
      ) {
        setAccessDenied(true);
      } else {
        setPageError(msg);
      }
    } finally {
      setLoadingData(false);
    }
  }, [searchQuery, statusFilter, typeFilter, planFilter, complianceFilter]);

  useEffect(() => {
    if (authLoading) return;
    if (!isConfigured) {
      loadPlatformData();
      return;
    }
    if (user) {
      loadPlatformData();
    }
  }, [authLoading, isConfigured, user, loadPlatformData]);

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    if (!identifier.trim() || !password) {
      setLoginError("Please enter your admin username/email and password.");
      return;
    }
    setLoginBusy(true);
    try {
      await signIn(identifier, password);
      setPassword("");
    } catch (err) {
      setLoginError(err?.message || "Invalid admin credentials.");
    } finally {
      setLoginBusy(false);
    }
  };

  const applyStoreBlockStatus = async (store, nextActive, blockReason = "") => {
    setBusyStoreId(store.id);
    setToast("");
    setPageError("");
    try {
      const updated = await updatePlatformPharmacy(store.id, {
        is_active: nextActive,
        block_reason: nextActive ? "" : blockReason.trim(),
      });
      setPharmacies((prev) =>
        prev.map((item) => (item.id === store.id ? updated : item))
      );
      setSelectedDetail((prev) =>
        prev?.pharmacy?.id === store.id ? { ...prev, pharmacy: updated } : prev
      );
      setEditDraft((prev) =>
        prev && selectedDetail?.pharmacy?.id === store.id
          ? {
              ...prev,
              is_active: Boolean(updated.is_active),
              block_reason: updated.block_reason || "",
            }
          : prev
      );
      setToast(
        updated.is_active
          ? `${updated.name} is now Unblocked — Public QR (/${updated.slug}/home) is live.`
          : `${updated.name} has been Blocked — Public QR (/${updated.slug}/home) is now disabled.`
      );
      const ov = await fetchPlatformOverview();
      setOverview(ov);
      return updated;
    } catch (err) {
      setPageError(err?.message || "Could not update store block status.");
      return null;
    } finally {
      setBusyStoreId(null);
    }
  };

  const handleToggleActive = async (store) => {
    if (store.is_active) {
      setBlockTarget(store);
      setBlockReasonInput(store.block_reason || "");
      return;
    }
    await applyStoreBlockStatus(store, true, "");
  };

  const handleConfirmBlockStore = async (e) => {
    e.preventDefault();
    if (!blockTarget) return;
    const updated = await applyStoreBlockStatus(
      blockTarget,
      false,
      blockReasonInput
    );
    if (updated) {
      setBlockTarget(null);
      setBlockReasonInput("");
    }
  };

  const handlePlanChange = async (store, nextPlan) => {
    if (nextPlan === store.plan_type) return;
    setBusyStoreId(store.id);
    setToast("");
    setPageError("");
    try {
      const updated = await updatePlatformPharmacy(store.id, {
        plan_type: nextPlan,
      });
      setPharmacies((prev) =>
        prev.map((item) => (item.id === store.id ? updated : item))
      );
      setToast(`Updated ${updated.name} plan to ${planLabels[nextPlan] || nextPlan}.`);
      const ov = await fetchPlatformOverview();
      setOverview(ov);
    } catch (err) {
      setPageError(err?.message || "Could not update subscription plan.");
    } finally {
      setBusyStoreId(null);
    }
  };

  const handleSavePricing = async (e) => {
    e.preventDefault();
    setSavingPricing(true);
    setPageError("");
    setToast("");
    try {
      const updated = await updatePlatformPricing({
        self_update_plan_name: pricingDraft.self_update_plan_name.trim(),
        self_update_annual_price: Number(pricingDraft.self_update_annual_price),
        self_update_description: pricingDraft.self_update_description.trim(),
        managed_plan_name: pricingDraft.managed_plan_name.trim(),
        managed_annual_price: Number(pricingDraft.managed_annual_price),
        managed_description: pricingDraft.managed_description.trim(),
        support_email: (pricingDraft.support_email || "").trim(),
        support_phone: (pricingDraft.support_phone || "").trim(),
        support_whatsapp: (pricingDraft.support_whatsapp || "").trim(),
        ai_assistant_enabled: pricingDraft.ai_assistant_enabled !== false,
        ai_assistant_name: (pricingDraft.ai_assistant_name || "").trim() || "ReconMart AI Assistant",
        ai_welcome_message: (pricingDraft.ai_welcome_message || "").trim(),
        ai_custom_instructions: (pricingDraft.ai_custom_instructions || "").trim(),
      });
      setPricingDraft({ ...DEFAULT_PLATFORM_PRICING, ...updated });
      setOverview((prev) => (prev ? { ...prev, pricing: updated } : prev));
      setToast(
        `Annual pricing updated: Self-Update ₹${formatInrNum(
          updated.self_update_annual_price
        )}/yr • Managed ₹${formatInrNum(updated.managed_annual_price)}/yr.`
      );
    } catch (err) {
      setPageError(err?.message || "Could not save annual pricing.");
    } finally {
      setSavingPricing(false);
    }
  };

  const handleSavePopup = async (e) => {
    e.preventDefault();
    setSavingPopup(true);
    setPageError("");
    setToast("");
    try {
      const updated = await updatePlatformPopup({
        is_enabled: Boolean(popupDraft.is_enabled),
        badge_text: popupDraft.badge_text.trim(),
        title: popupDraft.title.trim(),
        subtitle: popupDraft.subtitle.trim(),
        offer_highlight: popupDraft.offer_highlight.trim(),
        coupon_code: popupDraft.coupon_code.trim(),
        highlights: popupDraft.highlights,
        cta_label: popupDraft.cta_label.trim(),
        cta_link: popupDraft.cta_link.trim() || "/register",
        dismiss_label: popupDraft.dismiss_label.trim(),
        theme_style: popupDraft.theme_style,
        layout_style: popupDraft.layout_style,
        card_radius: popupDraft.card_radius,
        delay_seconds: Number(popupDraft.delay_seconds || 0),
        show_frequency: popupDraft.show_frequency,
      });
      setPopupDraft({ ...DEFAULT_POPUP_CONFIG, ...updated });
      setOverview((prev) => (prev ? { ...prev, popup: updated } : prev));
      setToast(
        updated.is_enabled
          ? `Registration Popup & Offer saved (v${updated.popup_version}) — visitors will now see the updated card!`
          : `Registration Popup turned OFF (v${updated.popup_version}).`
      );
    } catch (err) {
      setPageError(err?.message || "Could not save popup configuration.");
    } finally {
      setSavingPopup(false);
    }
  };

  const handleToggleSupportTicketStatus = async (ticket) => {
    const nextStatus = ticket.status === "OPEN" ? "RESOLVED" : "OPEN";
    setBusyTicketId(ticket.id);
    setPageError("");
    try {
      const updated = await updatePlatformSupportRequest(ticket.id, {
        status: nextStatus,
      });
      setSupportRequests((prev) =>
        prev.map((item) => (item.id === ticket.id ? updated : item))
      );
      setToast(`Support request #${ticket.id} marked ${updated.status}.`);
      const ov = await fetchPlatformOverview();
      setOverview(ov);
    } catch (err) {
      setPageError(err?.message || "Could not update support request.");
    } finally {
      setBusyTicketId(null);
    }
  };

  const handleSendBroadcastEmail = async (e) => {
    e.preventDefault();
    setSendingBroadcast(true);
    setBroadcastResult(null);
    setBroadcastError("");
    setPageError("");
    setToast("");
    try {
      const payload = {
        audience: emailDraft.audience,
        subject: emailDraft.subject.trim(),
        message: emailDraft.message.trim(),
        include_store_links: Boolean(emailDraft.include_store_links),
        attach_qr: Boolean(emailDraft.attach_qr),
      };
      if (emailDraft.audience === "single") {
        payload.pharmacy_id = Number(emailDraft.pharmacy_id);
      }
      const res = await sendPlatformBroadcastEmail(payload);
      setBroadcastResult(res);
      setToast(res?.detail || "Email sent successfully.");
    } catch (err) {
      const msg = err?.message || "Failed to send email.";
      setBroadcastError(msg);
      setPageError(msg);
    } finally {
      setSendingBroadcast(false);
    }
  };

  const openOcrForStore = (store) => {
    setSelectedDetail(null);
    setOcrPharmacyId(String(store.id));
    setActiveTab("ocr");
  };

  const openEmailComposerForStore = (store) => {
    setSelectedDetail(null);
    setEmailDraft((prev) => ({
      ...prev,
      audience: "single",
      pharmacy_id: String(store.id),
    }));
    setBroadcastResult(null);
    setBroadcastError("");
    setActiveTab("email");
  };

  const openManageModal = async (store) => {
    setSelectedDetail({ pharmacy: store, medicines: [], logs: [] });
    setEditDraft({
      name: store.name || "",
      hospital_name: store.hospital_name || "",
      pharmacy_type: store.pharmacy_type || "RETAIL",
      license_no: store.license_no || "",
      second_license_no: store.second_license_no || "",
      license_holder_name: store.license_holder_name || "",
      district: store.district || "",
      state: store.state || "",
      pincode: store.pincode || "",
      phone: store.phone || "",
      email: store.email || "",
      opening_hours: store.opening_hours || "",
      address: store.address || "",
      plan_type: store.plan_type || "TRIAL",
      is_active: Boolean(store.is_active),
      block_reason: store.block_reason || "",
    });
    setConfirmDeleteId(null);
    setDetailLoading(true);
    try {
      const detail = await fetchPlatformPharmacyDetail(store.id);
      setSelectedDetail(detail);
    } catch (err) {
      setPageError(err?.message || "Could not load store details.");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveModalEdit = async (e) => {
    e.preventDefault();
    if (!selectedDetail?.pharmacy || !editDraft) return;
    setSavingEdit(true);
    setPageError("");
    setToast("");
    try {
      const updated = await updatePlatformPharmacy(
        selectedDetail.pharmacy.id,
        editDraft
      );
      setSelectedDetail((prev) => (prev ? { ...prev, pharmacy: updated } : prev));
      setPharmacies((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setToast(`Saved changes for ${updated.name}.`);
      const ov = await fetchPlatformOverview();
      setOverview(ov);
    } catch (err) {
      setPageError(err?.message || "Failed to update pharmacy.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleModalRegenerateQr = async () => {
    if (!selectedDetail?.pharmacy) return;
    setModalActionBusy("qr");
    setPageError("");
    setToast("");
    try {
      const updated = await regeneratePlatformPharmacyQr(selectedDetail.pharmacy.id);
      setSelectedDetail((prev) => (prev ? { ...prev, pharmacy: updated } : prev));
      setPharmacies((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setToast(`Regenerated Counter QR for ${updated.name}.`);
    } catch (err) {
      setPageError(err?.message || "Failed to regenerate QR.");
    } finally {
      setModalActionBusy("");
    }
  };

  const handleModalSendEmail = async () => {
    if (!selectedDetail?.pharmacy) return;
    setModalActionBusy("email");
    setPageError("");
    setToast("");
    try {
      const res = await sendPlatformPharmacyEmail(selectedDetail.pharmacy.id);
      setToast(res?.detail || "Portal email sent to store owner.");
    } catch (err) {
      setPageError(err?.message || "Failed to send portal email.");
    } finally {
      setModalActionBusy("");
    }
  };

  const handleDeleteStore = async (storeId) => {
    setModalActionBusy("delete");
    setPageError("");
    setToast("");
    try {
      await deletePlatformPharmacy(storeId);
      setPharmacies((prev) => prev.filter((item) => item.id !== storeId));
      setSelectedDetail(null);
      setConfirmDeleteId(null);
      setToast("Pharmacy store deleted from ReconMart.");
      const ov = await fetchPlatformOverview();
      setOverview(ov);
    } catch (err) {
      setPageError(err?.message || "Failed to delete pharmacy.");
    } finally {
      setModalActionBusy("");
    }
  };

  const filteredLocalPharmacies = useMemo(() => {
    if (!overview?.isDemoFallback) return pharmacies;
    const q = searchQuery.trim().toLowerCase();
    return pharmacies.filter((p) => {
      if (statusFilter === "true" && !p.is_active) return false;
      if (statusFilter === "false" && p.is_active) return false;
      if (typeFilter !== "all" && p.pharmacy_type !== typeFilter) return false;
      if (planFilter !== "all" && p.plan_type !== planFilter) return false;
      if (complianceFilter === "compliant" && !p.is_weekly_compliant) return false;
      if (complianceFilter === "overdue" && p.is_weekly_compliant) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.hospital_name || "").toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.license_no || "").toLowerCase().includes(q) ||
        (p.district || "").toLowerCase().includes(q)
      );
    });
  }, [
    overview?.isDemoFallback,
    pharmacies,
    searchQuery,
    statusFilter,
    typeFilter,
    planFilter,
    complianceFilter,
  ]);

  const overdueStores = useMemo(
    () => pharmacies.filter((p) => !p.is_weekly_compliant),
    [pharmacies]
  );

  const matchingEmailStores = useMemo(() => {
    return pharmacies.filter((p) => {
      if (emailDraft.audience === "single") {
        return String(p.id) === String(emailDraft.pharmacy_id);
      }
      if (emailDraft.audience === "active") return p.is_active;
      if (emailDraft.audience === "blocked") return !p.is_active;
      if (emailDraft.audience === "overdue") return !p.is_weekly_compliant;
      if (emailDraft.audience === "trial") return p.plan_type === "TRIAL";
      if (emailDraft.audience === "retail_annual") {
        return p.plan_type === "RETAIL_ANNUAL";
      }
      if (emailDraft.audience === "hospital_annual") {
        return p.plan_type === "HOSPITAL_ANNUAL";
      }
      return true;
    });
  }, [pharmacies, emailDraft.audience, emailDraft.pharmacy_id]);

  const matchingEmailRecipientsCount = useMemo(
    () =>
      matchingEmailStores.filter(
        (p) => (p.email || p.owner_email || "").trim().length > 0
      ).length,
    [matchingEmailStores]
  );

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f6f5] text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
      </div>
    );
  }

  // Unauthenticated -> MedDisclose Platform Admin Sign-In Gate
  if (isConfigured && !user) {
    return (
      <div className="flex min-h-screen flex-col justify-center bg-gradient-to-b from-[#eefbf5] to-[#f3f6f5] px-4 py-10">
        <div className="mx-auto w-full max-w-md space-y-5">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-emerald-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to ReconMart Home</span>
          </Link>

          <div className="rounded-3xl border border-emerald-200/80 bg-white p-6 shadow-sm sm:p-8">
            <div className="space-y-3">
              <img
                src="/images/reconmart-logo.png"
                alt="ReconMart"
                className="h-9 w-auto object-contain"
              />
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-emerald-300 shadow-xs">
                  <Lock className="h-5 w-5" />
                </span>
                <div>
                  <h1 className="text-lg font-extrabold text-slate-900">
                    ReconMart Platform Admin
                  </h1>
                  <p className="text-xs text-slate-500">
                    Superuser sign-in to manage all registered stores &amp; hospitals
                  </p>
                </div>
              </div>
            </div>

            {loginError && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
                {loginError}
              </div>
            )}

            <form onSubmit={handleAdminLogin} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="platform-admin-id"
                  className="block text-xs font-bold text-slate-700"
                >
                  Admin Username or Email
                </label>
                <input
                  id="platform-admin-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin@reconmart.in or superuser"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="platform-admin-pw"
                  className="block text-xs font-bold text-slate-700"
                >
                  Password
                </label>
                <input
                  id="platform-admin-pw"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loginBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-extrabold text-white shadow-xs hover:bg-slate-800 disabled:opacity-60"
              >
                {loginBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogIn className="h-4 w-4 text-emerald-300" />
                )}
                <span>Sign In to ReconMart Admin</span>
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
              <span>Pharmacy store owner?</span>
              <Link to="/login" className="font-bold text-emerald-700 hover:underline">
                Go to Store Login ↗
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated as non-staff user -> Access Denied Gate
  if (accessDenied) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f6f5] p-4">
        <div className="w-full max-w-md rounded-3xl border border-rose-200 bg-white p-7 text-center shadow-sm">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </span>
          <h1 className="mt-3 text-lg font-extrabold text-slate-900">
            Platform Admin Access Required
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Signed in as{" "}
            <span className="font-bold text-slate-900">
              {user?.email || user?.username}
            </span>
            . This portal is restricted to ReconMart staff / superuser
            accounts.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to="/admin"
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              Open Store Admin
            </Link>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Switch Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f3f6f5] text-slate-900">
      {/* Top MedDisclose Platform Admin Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex shrink-0 rounded-xl bg-white/95 px-2.5 py-1 shadow-xs"
            >
              <img
                src="/images/reconmart-logo.png"
                alt="ReconMart"
                className="h-7 w-auto object-contain"
              />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base">
                  ReconMart — Platform Admin Panel
                </h1>
                {overview?.isDemoFallback && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-400/40">
                    Demo Preview
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                {user?.email || user?.username || "Platform Administrator"} • Multi-tenant Store &amp; UPFSDA Oversight
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={loadPlatformData}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingData ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-bold text-emerald-300 hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Public Portal</span>
            </Link>
            {user && (
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-950/50 px-3 py-1.5 font-bold text-rose-200 hover:bg-rose-900/60"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        {/* Notifications */}
        {toast && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900 shadow-2xs">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              <span>{toast}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast("")}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {pageError && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900 shadow-2xs">
            <span>{pageError}</span>
            <button
              type="button"
              onClick={() => setPageError("")}
              className="rounded-lg p-1 text-rose-700 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* KPI Overview Cards */}
        {overview && (
          <section
            aria-label="Platform Overview KPIs"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Registered Stores
                </span>
                <Store className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {overview.total_pharmacies}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] font-bold">
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                  {overview.active_pharmacies} Active
                </span>
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-800">
                  {overview.inactive_pharmacies} Blocked (QR Off)
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Weekly Compliance (≤7d)
                </span>
                <FileCheck2 className="h-4 w-4 text-teal-700" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {overview.weekly_compliant_count}
                <span className="ml-1.5 text-xs font-semibold text-slate-500">
                  / {overview.total_pharmacies}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] font-bold">
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                  Compliant: {overview.weekly_compliant_count}
                </span>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">
                  Overdue: {overview.overdue_count}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Retail vs Hospital &amp; Plans
                </span>
                <Building2 className="h-4 w-4 text-sky-700" />
              </div>
              <div className="mt-2 text-sm font-extrabold text-slate-900">
                {overview.retail_count} Retail • {overview.hospital_count} Hospital
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                  Trial: {overview.plan_breakdown?.TRIAL ?? 0}
                </span>
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-teal-800">
                  Self ₹{formatInrNum(pricingDraft.self_update_annual_price ?? 4999)}:{" "}
                  {overview.plan_breakdown?.RETAIL_ANNUAL ?? 0}
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  Managed ₹{formatInrNum(pricingDraft.managed_annual_price ?? 9999)}:{" "}
                  {overview.plan_breakdown?.HOSPITAL_ANNUAL ?? 0}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Catalog Medicines
                </span>
                <Package className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {overview.total_medicines}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] font-bold">
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                  {overview.in_stock_medicines} In Stock
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                  {overview.out_of_stock_medicines} Out
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab("stores")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "stores"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Store className="h-4 w-4" />
            <span>All Pharmacies &amp; Hospitals ({filteredLocalPharmacies.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "logs"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Activity className="h-4 w-4" />
            <span>Compliance &amp; Audit Logs</span>
            {overdueStores.length > 0 && (
              <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                {overdueStores.length} overdue
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("pricing")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "pricing"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <IndianRupee className="h-4 w-4" />
            <span>Annual Pricing (₹{formatInrNum(pricingDraft.self_update_annual_price)} / ₹{formatInrNum(pricingDraft.managed_annual_price)})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("popup")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "popup"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Gift className="h-4 w-4" />
            <span>Popup &amp; Offers</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                popupDraft.is_enabled
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {popupDraft.is_enabled ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("support")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "support"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Headphones className="h-4 w-4" />
            <span>Support Requests</span>
            {supportRequests.filter((t) => t.status === "OPEN").length > 0 && (
              <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                {supportRequests.filter((t) => t.status === "OPEN").length} open
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("email")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "email"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Mail className="h-4 w-4" />
            <span>Send Email</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("ocr")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "ocr"
                ? "bg-emerald-700 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Camera className="h-4 w-4" />
            <span>OCR Stock Scanner</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("software")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "software"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <HardDriveDownload className="h-4 w-4" />
            <span>Software / Electron</span>
          </button>
        </div>

        {/* TAB 1: ALL PHARMACIES & HOSPITALS */}
        {activeTab === "stores" && (
          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
            {/* Search & Filters */}
            <div className="space-y-3 border-b border-slate-200 p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search store name, hospital, slug, license no., district, owner email..."
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-10 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none sm:text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-700 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="all">All Status</option>
                    <option value="true">Active (QR Live)</option>
                    <option value="false">Blocked (QR Off)</option>
                  </select>

                  <select
                    aria-label="Filter by store category"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-700 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="all">Retail &amp; Hospital</option>
                    <option value="RETAIL">Retail Only</option>
                    <option value="HOSPITAL">Hospital Only</option>
                  </select>

                  <select
                    aria-label="Filter by plan"
                    value={planFilter}
                    onChange={(e) => setPlanFilter(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-700 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="all">All Plans</option>
                    <option value="TRIAL">{planLabels.TRIAL}</option>
                    <option value="RETAIL_ANNUAL">{planLabels.RETAIL_ANNUAL}</option>
                    <option value="HOSPITAL_ANNUAL">{planLabels.HOSPITAL_ANNUAL}</option>
                  </select>

                  <select
                    aria-label="Filter by weekly compliance"
                    value={complianceFilter}
                    onChange={(e) => setComplianceFilter(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-700 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="all">All Compliance</option>
                    <option value="compliant">Weekly Compliant</option>
                    <option value="overdue">Update Overdue</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Store Table */}
            {loadingData && pharmacies.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-16 text-xs font-bold text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                <span>Loading registered pharmacies...</span>
              </div>
            ) : filteredLocalPharmacies.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                <p className="font-bold text-slate-700">No stores match your filters.</p>
                <p className="mt-1">Try clearing the search query or filter dropdowns.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                      <th className="px-4 py-3.5">Store &amp; Hospital</th>
                      <th className="px-4 py-3.5">Drug Licenses</th>
                      <th className="px-4 py-3.5">Location &amp; Owner</th>
                      <th className="px-4 py-3.5">Pharmacist</th>
                      <th className="px-4 py-3.5 text-center">Stock &amp; Sync</th>
                      <th className="px-4 py-3.5">Plan</th>
                      <th className="px-4 py-3.5 text-center">Status</th>
                      <th className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLocalPharmacies.map((store) => {
                      const isBusy = busyStoreId === store.id;
                      const pharm = store.active_pharmacist;
                      return (
                        <tr
                          key={store.id}
                          className={`transition-colors ${
                            store.is_active
                              ? "hover:bg-emerald-50/30"
                              : "bg-rose-50/40 hover:bg-rose-50/70"
                          }`}
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <StoreLogo
                                storeName={store.name}
                                logoUrl={store.store_logo_url}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="font-extrabold text-slate-900">
                                  {store.name}
                                </div>
                                {store.hospital_name && (
                                  <div className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-teal-800">
                                    <Building2 className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{store.hospital_name}</span>
                                  </div>
                                )}
                                <div className="mt-0.5 flex items-center gap-1.5">
                                  <a
                                    href={`/${store.slug}/home`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={`font-mono text-[11px] font-bold hover:underline ${
                                      store.is_active
                                        ? "text-emerald-700"
                                        : "text-rose-700 line-through"
                                    }`}
                                  >
                                    /{store.slug}/home
                                  </a>
                                  {!store.is_active && (
                                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-800">
                                      QR Disabled
                                    </span>
                                  )}
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                    {store.pharmacy_type}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="font-mono font-bold text-slate-800">
                              {store.license_no}
                            </div>
                            {store.second_license_no && (
                              <div className="mt-0.5 font-mono text-[11px] font-semibold text-teal-800">
                                2nd: {store.second_license_no}
                              </div>
                            )}
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {store.license_holder_name}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-slate-800">
                              {store.district}, {store.state}{" "}
                              {store.pincode ? `- ${store.pincode}` : ""}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {store.owner_email || store.email || "—"}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {store.phone}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            {pharm ? (
                              <div className="flex items-center gap-2">
                                <PharmacistAvatar
                                  name={pharm.name}
                                  photoUrl={pharm.photo_url}
                                />
                                <div>
                                  <div className="font-bold text-slate-900">
                                    {pharm.name}
                                  </div>
                                  <div className="font-mono text-[11px] text-emerald-800">
                                    {pharm.registration_no}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">None assigned</span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-center">
                            <div className="font-extrabold text-slate-900">
                              {store.medicines_count ?? 0} meds
                            </div>
                            <span
                              className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                store.is_weekly_compliant
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {store.is_weekly_compliant ? "Compliant" : "Overdue"}
                            </span>
                          </td>

                          <td className="px-4 py-3.5">
                            <select
                              aria-label={`Plan for ${store.name}`}
                              disabled={isBusy}
                              value={store.plan_type}
                              onChange={(e) => handlePlanChange(store, e.target.value)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-800 focus:border-emerald-600 focus:outline-none disabled:opacity-60"
                            >
                              <option value="TRIAL">{planLabels.TRIAL}</option>
                              <option value="RETAIL_ANNUAL">{planLabels.RETAIL_ANNUAL}</option>
                              <option value="HOSPITAL_ANNUAL">{planLabels.HOSPITAL_ANNUAL}</option>
                            </select>
                          </td>

                          <td className="px-4 py-3.5 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                  store.is_active
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {store.is_active
                                  ? "Active • QR Live"
                                  : "Blocked • QR Off"}
                              </span>
                              {!store.is_active && store.block_reason && (
                                <span
                                  title={store.block_reason}
                                  className="max-w-[140px] truncate text-[10px] font-medium text-rose-700"
                                >
                                  {store.block_reason}
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleActive(store)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-extrabold transition-colors disabled:opacity-60 ${
                                  store.is_active
                                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                }`}
                              >
                                {store.is_active ? (
                                  <>
                                    <ShieldBan className="h-3 w-3" />
                                    <span>Block Store</span>
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="h-3 w-3" />
                                    <span>Unblock</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openManageModal(store)}
                                className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                              >
                                Inspect / Edit
                              </button>
                              <a
                                href={`/${store.slug}/home`}
                                target="_blank"
                                rel="noreferrer"
                                title="Open public QR page"
                                className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: COMPLIANCE & AUDIT LOGS */}
        {activeTab === "logs" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Overdue Stores Alert List */}
            <section className="rounded-3xl border border-amber-200 bg-white p-5 shadow-xs lg:col-span-5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Weekly Update Overdue ({overdueStores.length})
                </h2>
              </div>

              {overdueStores.length === 0 ? (
                <div className="py-10 text-center text-xs font-semibold text-emerald-700">
                  All registered stores are compliant with the 7-day weekly stock update requirement.
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {overdueStores.map((store) => (
                    <li key={store.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-extrabold text-slate-900">
                          {store.name}
                        </p>
                        {store.hospital_name && (
                          <p className="truncate text-[11px] font-bold text-teal-800">
                            {store.hospital_name}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500">
                          Last update: {formatDateTime(store.last_stock_updated_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openManageModal(store)}
                        className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                      >
                        Inspect
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recent Stock Update Logs */}
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <ClipboardList className="h-4 w-4 text-emerald-700" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Recent Platform Stock Sync Logs
                </h2>
              </div>

              {(overview?.recent_logs || []).length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No stock sync logs recorded yet.
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                        <th className="py-2 pr-3">Store</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3 text-right">Records</th>
                        <th className="py-2 pr-3">Remarks</th>
                        <th className="py-2 text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {overview.recent_logs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-bold text-slate-900">
                              {log.pharmacy_name}
                            </div>
                            <div className="font-mono text-[10px] text-emerald-700">
                              /{log.pharmacy_slug}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {log.update_type}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-bold text-slate-900">
                            {log.records_processed}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600">
                            {log.remarks || "—"}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap text-[11px] text-slate-500">
                            {formatDateTime(log.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: ADJUST ANNUAL PRICING */}
        {activeTab === "pricing" && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Adjust Annual Subscription Pricing
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Changes saved here immediately update the Landing Page pricing cards and Pharmacy Registration plan options.
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800 ring-1 ring-emerald-200">
                <IndianRupee className="h-3.5 w-3.5" />
                <span>
                  Live: ₹{formatInrNum(pricingDraft.self_update_annual_price)} / ₹
                  {formatInrNum(pricingDraft.managed_annual_price)}
                </span>
              </div>
            </div>

            <form onSubmit={handleSavePricing} className="mt-5 space-y-5 text-xs">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {/* Plan 1: Self-Update Stock */}
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Plan 1 • Pharmacist Self-Update (RETAIL_ANNUAL)
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 font-mono font-extrabold text-slate-900 ring-1 ring-slate-200">
                      ₹{formatInrNum(pricingDraft.self_update_annual_price)}/yr
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Plan Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={pricingDraft.self_update_plan_name}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          self_update_plan_name: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Annual Price (₹ INR) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={pricingDraft.self_update_annual_price}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          self_update_annual_price: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-extrabold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Short Description *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={pricingDraft.self_update_description}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          self_update_description: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Plan 2: Auto & ReconMart Managed */}
                <div className="space-y-3 rounded-2xl border-2 border-emerald-600/40 bg-emerald-50/40 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900">
                      Plan 2 • Auto &amp; Managed (HOSPITAL_ANNUAL)
                    </span>
                    <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 font-mono font-extrabold text-white">
                      ₹{formatInrNum(pricingDraft.managed_annual_price)}/yr
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Plan Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={pricingDraft.managed_plan_name}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          managed_plan_name: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Annual Price (₹ INR) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={pricingDraft.managed_annual_price}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          managed_annual_price: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-extrabold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Short Description *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={pricingDraft.managed_description}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          managed_description: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
                <div>
                  <h3 className="font-extrabold text-slate-900">
                    WhatsApp &amp; Support Team Contact Details (Site-Wide &amp; Blocked QR)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Used for the floating WhatsApp Support button, AI handoff links, footer support modal, and blocked QR pages.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block font-bold text-slate-700">
                      Support Email
                    </label>
                    <input
                      type="email"
                      value={pricingDraft.support_email ?? "support@reconmart.com"}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          support_email: e.target.value,
                        })
                      }
                      placeholder="support@reconmart.com"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Support Phone (Call Button)
                    </label>
                    <input
                      type="text"
                      value={pricingDraft.support_phone ?? ""}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          support_phone: e.target.value,
                        })
                      }
                      placeholder="+91 9919855322"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      WhatsApp Support Number
                    </label>
                    <input
                      type="text"
                      value={pricingDraft.support_whatsapp ?? ""}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          support_whatsapp: e.target.value,
                        })
                      }
                      placeholder="919919855322"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-emerald-950">
                      AI Conversation Assistant Settings
                    </h3>
                    <p className="mt-0.5 text-[11px] text-emerald-900/80">
                      Answers visitor &amp; pharmacy questions automatically (uses GEMINI_API_KEY / OPENAI_API_KEY if set, otherwise built-in smart assistant) and hands off to WhatsApp Support.
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-emerald-900 ring-1 ring-emerald-300">
                    Mode:{" "}
                    {pricingDraft.ai_provider_mode === "gemini"
                      ? "Live Gemini AI"
                      : pricingDraft.ai_provider_mode === "openai"
                      ? "Live OpenAI"
                      : "Built-in ReconMart AI"}
                  </span>
                </div>

                <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={pricingDraft.ai_assistant_enabled !== false}
                    onChange={(e) =>
                      setPricingDraft({
                        ...pricingDraft,
                        ai_assistant_enabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>Enable AI Conversation Widget on Website &amp; QR Store Pages</span>
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-slate-700">
                      AI Assistant Name
                    </label>
                    <input
                      type="text"
                      value={pricingDraft.ai_assistant_name ?? "ReconMart AI Assistant"}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          ai_assistant_name: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      AI Welcome Message
                    </label>
                    <input
                      type="text"
                      value={pricingDraft.ai_welcome_message ?? ""}
                      onChange={(e) =>
                        setPricingDraft({
                          ...pricingDraft,
                          ai_welcome_message: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Custom AI Business Instructions / FAQs (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={pricingDraft.ai_custom_instructions ?? ""}
                    onChange={(e) =>
                      setPricingDraft({
                        ...pricingDraft,
                        ai_custom_instructions: e.target.value,
                      })
                    }
                    placeholder="e.g. Mention special 10% festival discount for multi-branch hospitals, or share Lucknow onboarding contact..."
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPricing}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60"
                >
                  {savingPricing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>Save Annual Pricing &amp; Support</span>
                </button>
              </div>
            </form>
          </section>
        )}

        {/* TAB 4: REGISTRATION POPUP CARD, OFFERS & STYLE CONTROL */}
        {activeTab === "popup" && (
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Editor Form */}
            <form
              onSubmit={handleSavePopup}
              className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Website Registration Popup &amp; Offer Card
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Customize the promotional registration popup shown on{" "}
                    <span className="font-mono font-bold text-emerald-700">/</span>. Saving bumps version (v{popupDraft.popup_version || 1}) so visitors see updates right away.
                  </p>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-800">
                  <input
                    type="checkbox"
                    checked={Boolean(popupDraft.is_enabled)}
                    onChange={(e) =>
                      setPopupDraft({
                        ...popupDraft,
                        is_enabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>
                    {popupDraft.is_enabled ? "Popup Enabled (Live)" : "Popup Turned Off"}
                  </span>
                </label>
              </div>

              {/* Card Style & Display Controls */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="flex items-center gap-2 font-extrabold text-slate-900">
                  <Palette className="h-4 w-4 text-emerald-700" />
                  <span>Popup Style &amp; Display Controls</span>
                </div>

                <div>
                  <span className="block font-bold text-slate-700">
                    Card Color Theme
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {Object.entries(POPUP_THEMES).map(([key, themeCfg]) => {
                      const active = popupDraft.theme_style === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            setPopupDraft({ ...popupDraft, theme_style: key })
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold transition-all ${
                            active
                              ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <span
                            className={`h-3 w-3 rounded-full bg-gradient-to-r ${themeCfg.swatch}`}
                          />
                          <span>{themeCfg.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block font-bold text-slate-700">
                      Popup Layout Style
                    </label>
                    <select
                      value={popupDraft.layout_style}
                      onChange={(e) =>
                        setPopupDraft({
                          ...popupDraft,
                          layout_style: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="center_modal">Centered Offer Card</option>
                      <option value="corner_card">Bottom-Right Floating Card</option>
                      <option value="top_spotlight">Top Spotlight Card</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Corner Style
                    </label>
                    <select
                      value={popupDraft.card_radius}
                      onChange={(e) =>
                        setPopupDraft({
                          ...popupDraft,
                          card_radius: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="rounded">Smooth Rounded</option>
                      <option value="pill_soft">Extra Soft 3XL</option>
                      <option value="sharp">Crisp Classic</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700">
                      Show Frequency
                    </label>
                    <select
                      value={popupDraft.show_frequency}
                      onChange={(e) =>
                        setPopupDraft({
                          ...popupDraft,
                          show_frequency: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="once_per_session">Once Per Session</option>
                      <option value="once_per_update">Until Popup Changes</option>
                      <option value="always">Every Page Visit</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-slate-700">
                      Open Delay (Seconds)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={popupDraft.delay_seconds}
                      onChange={(e) =>
                        setPopupDraft({
                          ...popupDraft,
                          delay_seconds: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Promo / Offer Code (Optional)
                    </label>
                    <input
                      type="text"
                      value={popupDraft.coupon_code}
                      onChange={(e) =>
                        setPopupDraft({
                          ...popupDraft,
                          coupon_code: e.target.value,
                        })
                      }
                      placeholder="e.g. RECON2026"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Offer Content Fields */}
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">
                    Top Badge Text
                  </label>
                  <input
                    type="text"
                    value={popupDraft.badge_text}
                    onChange={(e) =>
                      setPopupDraft({ ...popupDraft, badge_text: e.target.value })
                    }
                    placeholder="Limited Launch Offer"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    CTA Button Destination
                  </label>
                  <input
                    type="text"
                    value={popupDraft.cta_link}
                    onChange={(e) =>
                      setPopupDraft({ ...popupDraft, cta_link: e.target.value })
                    }
                    placeholder="/register or #pricing"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700">
                    Popup Card Headline *
                  </label>
                  <input
                    type="text"
                    required
                    value={popupDraft.title}
                    onChange={(e) =>
                      setPopupDraft({ ...popupDraft, title: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Subtitle / Description
                  </label>
                  <textarea
                    rows={2}
                    value={popupDraft.subtitle}
                    onChange={(e) =>
                      setPopupDraft({ ...popupDraft, subtitle: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Offer Highlight Text
                  </label>
                  <input
                    type="text"
                    value={popupDraft.offer_highlight}
                    onChange={(e) =>
                      setPopupDraft({
                        ...popupDraft,
                        offer_highlight: e.target.value,
                      })
                    }
                    placeholder="e.g. Save ₹1,000 on Annual Managed Plan + Free Counter QR Standee!"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Offer Benefits List (One per line)
                  </label>
                  <textarea
                    rows={3}
                    value={popupDraft.highlights}
                    onChange={(e) =>
                      setPopupDraft({
                        ...popupDraft,
                        highlights: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-slate-700">
                      Primary Button Label *
                    </label>
                    <input
                      type="text"
                      required
                      value={popupDraft.cta_label}
                      onChange={(e) =>
                        setPopupDraft({
                          ...popupDraft,
                          cta_label: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Dismiss Button Label
                    </label>
                    <input
                      type="text"
                      value={popupDraft.dismiss_label}
                      onChange={(e) =>
                        setPopupDraft({
                          ...popupDraft,
                          dismiss_label: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setPopupDraft(DEFAULT_POPUP_CONFIG)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Reset Default Copy
                </button>
                <button
                  type="submit"
                  disabled={savingPopup}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60"
                >
                  {savingPopup ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>Save Popup &amp; Publish Offer</span>
                </button>
              </div>
            </form>

            {/* Live Popup Card Style Preview */}
            <div className="space-y-3 rounded-3xl border border-slate-200 bg-slate-100/90 p-5 shadow-xs lg:col-span-5 sm:p-6">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  <Sparkles className="h-4 w-4 text-emerald-700" />
                  <span>Live Card Preview</span>
                </span>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                  {popupDraft.layout_style.replace(/_/g, " ")} •{" "}
                  {popupDraft.is_enabled ? "Active" : "Hidden"}
                </span>
              </div>

              <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-gradient-to-br from-slate-200/70 to-emerald-50/70 p-4">
                <RegistrationOfferPopupCard popup={popupDraft} previewMode />
              </div>
            </div>
          </section>
        )}

        {/* TAB 5: BLOCKED QR & SUPPORT REQUESTS */}
        {activeTab === "support" && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                  Blocked QR &amp; Store Support Requests ({supportRequests.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Inquiries sent by visitors or store owners from the Blocked QR screen. You can adjust Support Email, Phone &amp; WhatsApp in the Annual Pricing tab.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("pricing")}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Edit Support Phone / Email
              </button>
            </div>

            {supportRequests.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                No support requests received yet.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {supportRequests.map((ticket) => {
                  const isTicketBusy = busyTicketId === ticket.id;
                  const linkedStore = pharmacies.find(
                    (p) => p.id === ticket.pharmacy_id
                  );
                  return (
                    <div
                      key={ticket.id}
                      className={`rounded-2xl border p-4 text-xs ${
                        ticket.status === "OPEN"
                          ? "border-rose-200 bg-rose-50/40"
                          : "border-slate-200 bg-slate-50/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                ticket.status === "OPEN"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {ticket.status}
                            </span>
                            <span className="font-extrabold text-slate-900">
                              #{ticket.id} • {ticket.store_name || ticket.store_slug || "General Inquiry"}
                            </span>
                            {ticket.store_slug && (
                              <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                                /{ticket.store_slug}/home
                              </span>
                            )}
                          </div>
                          <p className="font-semibold text-slate-700">
                            From: {ticket.contact_name} • Phone:{" "}
                            <a
                              href={`tel:${ticket.contact_phone}`}
                              className="font-mono font-bold text-teal-800 hover:underline"
                            >
                              {ticket.contact_phone}
                            </a>{" "}
                            • {formatDateTime(ticket.created_at)}
                          </p>
                          <p className="mt-1 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-800">
                            {ticket.message}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {linkedStore && !linkedStore.is_active && (
                            <button
                              type="button"
                              disabled={busyStoreId === linkedStore.id}
                              onClick={() => applyStoreBlockStatus(linkedStore, true, "")}
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-60"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>Unblock Store</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isTicketBusy}
                            onClick={() => handleToggleSupportTicketStatus(ticket)}
                            className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold disabled:opacity-60 ${
                              ticket.status === "OPEN"
                                ? "border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {ticket.status === "OPEN" ? "Mark Resolved" : "Reopen"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 6: SEND INFORMATION & PORTAL EMAIL TO STORES */}
        {activeTab === "email" && (
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form
              onSubmit={handleSendBroadcastEmail}
              className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Send Information Email to Registered Users
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Broadcast important announcements, compliance updates, or custom information to every registered pharmacy/hospital store (or a specific group).
                  </p>
                </div>
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-extrabold text-emerald-900">
                  {matchingEmailRecipientsCount} recipient(s)
                </span>
              </div>

              {/* Audience & Single Store Selector */}
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">
                    Send To (Recipients) *
                  </label>
                  <select
                    value={emailDraft.audience}
                    onChange={(e) =>
                      setEmailDraft({
                        ...emailDraft,
                        audience: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="all">
                      All Registered Stores ({pharmacies.length})
                    </option>
                    <option value="active">Active Stores Only (QR Live)</option>
                    <option value="blocked">Blocked Stores Only (QR Off)</option>
                    <option value="overdue">Weekly Stock Overdue Stores</option>
                    <option value="trial">Free Trial Plan Stores</option>
                    <option value="retail_annual">
                      {planLabels.RETAIL_ANNUAL} Stores
                    </option>
                    <option value="hospital_annual">
                      {planLabels.HOSPITAL_ANNUAL} Stores
                    </option>
                    <option value="single">Single Specific Store</option>
                  </select>
                </div>

                {emailDraft.audience === "single" && (
                  <div>
                    <label className="block font-bold text-slate-700">
                      Select Store *
                    </label>
                    <select
                      required
                      value={emailDraft.pharmacy_id}
                      onChange={(e) =>
                        setEmailDraft({
                          ...emailDraft,
                          pharmacy_id: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="">-- Choose Store --</option>
                      {pharmacies.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.owner_email || p.email || "no email"})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Quick Info Templates */}
              <div className="space-y-1.5 text-xs">
                <span className="block font-bold text-slate-700">
                  Quick Information Templates
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEmailDraft((prev) => ({
                        ...prev,
                        subject: "ReconMart Weekly Medicine Stock Update Reminder",
                        message:
                          "Please log in to your ReconMart Store Backpanel and upload this week's updated medicine stock & PTR/PTC CSV/Excel sheet to stay 100% UPFSDA compliant.",
                        include_store_links: true,
                      }))
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Weekly Stock Reminder
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEmailDraft((prev) => ({
                        ...prev,
                        subject: "Your ReconMart Portal Login, QR Standee & Store Info",
                        message:
                          "Here are your official ReconMart store access links, drug license summary, and public Counter QR portal details for your pharmacy.",
                        include_store_links: true,
                        attach_qr: true,
                      }))
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Store Portal + QR Details
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEmailDraft((prev) => ({
                        ...prev,
                        subject: "ReconMart Annual Compliance Plans & Offer Update",
                        message: `Upgrade or renew your ReconMart compliance plan today:\n• ${pricingDraft.self_update_plan_name}: ₹${formatInrNum(
                          pricingDraft.self_update_annual_price
                        )}/year\n• ${pricingDraft.managed_plan_name}: ₹${formatInrNum(
                          pricingDraft.managed_annual_price
                        )}/year\n\nReply to this email or contact ${
                          pricingDraft.support_email || "support@reconmart.com"
                        } for onboarding help.`,
                        include_store_links: true,
                      }))
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Plan &amp; Offer Notice
                  </button>
                </div>
              </div>

              {/* Subject & Information Message */}
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700">
                    Email Subject *
                  </label>
                  <input
                    type="text"
                    required
                    value={emailDraft.subject}
                    onChange={(e) =>
                      setEmailDraft({ ...emailDraft, subject: e.target.value })
                    }
                    placeholder="e.g. Important UPFSDA Compliance Notice / ReconMart Store Details"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Information / Message Body *
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={emailDraft.message}
                    onChange={(e) =>
                      setEmailDraft({ ...emailDraft, message: e.target.value })
                    }
                    placeholder="Write the information or announcement you want every selected store user to receive..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Options */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={Boolean(emailDraft.include_store_links)}
                    onChange={(e) =>
                      setEmailDraft({
                        ...emailDraft,
                        include_store_links: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>
                    Include each user&apos;s Store Info (Store Name, License, Status, Backpanel &amp; Public QR URL)
                  </span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={Boolean(emailDraft.attach_qr)}
                    onChange={(e) =>
                      setEmailDraft({
                        ...emailDraft,
                        attach_qr: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>Attach each store&apos;s Counter QR Code PNG</span>
                </label>
              </div>

              {broadcastError && (
                <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-800">
                  {broadcastError}
                </div>
              )}

              {broadcastResult && (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-extrabold">{broadcastResult.detail}</p>
                  {(broadcastResult.sent_recipients || []).length > 0 && (
                    <p className="mt-1 text-[11px] font-semibold text-emerald-800">
                      Delivered to:{" "}
                      {broadcastResult.sent_recipients
                        .map((r) => `${r.store} (${r.email})`)
                        .join(", ")}
                      . Please also check Spam / Promotions if not in Primary inbox.
                    </p>
                  )}
                  {(broadcastResult.failed || []).length > 0 && (
                    <ul className="mt-1.5 list-disc pl-4 text-[11px] text-rose-800">
                      {broadcastResult.failed.map((f, idx) => (
                        <li key={idx}>
                          {f.store} ({f.email}): {f.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sendingBroadcast || matchingEmailRecipientsCount === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60"
                >
                  {sendingBroadcast ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>
                    Send Email to {matchingEmailRecipientsCount} User(s)
                  </span>
                </button>
              </div>
            </form>

            {/* Recipients Preview Sidebar */}
            <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Recipient Preview ({matchingEmailStores.length})
                </h3>
                <span className="text-[11px] font-bold text-emerald-700">
                  {matchingEmailRecipientsCount} with email
                </span>
              </div>

              {matchingEmailStores.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  No stores match this audience filter.
                </p>
              ) : (
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1 text-xs">
                  {matchingEmailStores.map((store) => {
                    const targetEmail = store.email || store.owner_email || "";
                    return (
                      <div
                        key={store.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-extrabold text-slate-900">
                            {store.name}
                          </p>
                          <p className="truncate font-mono text-[11px] text-slate-600">
                            {targetEmail || "No email on file"}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            store.is_active
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {store.is_active ? "Active" : "Blocked"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 7: SUPER-ADMIN ONLY OCR PHOTO STOCK SCANNER */}
        {activeTab === "ocr" && (
          <SuperAdminOcrPanel
            pharmacies={pharmacies}
            initialPharmacyId={ocrPharmacyId}
            onStockCommitted={async (res) => {
              if (res?.detail) setToast(res.detail);
              await loadPlatformData();
            }}
          />
        )}

        {/* TAB 8: ELECTRON DESKTOP & ANDROID SOFTWARE RELEASES */}
        {activeTab === "software" && <SuperAdminSoftwarePanel />}
      </main>

      {/* Store Inspect & Edit Modal */}
      {selectedDetail && editDraft && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-slate-950 px-5 py-4 text-white">
              <div className="flex items-center gap-3">
                <StoreLogo
                  storeName={selectedDetail.pharmacy.name}
                  logoUrl={selectedDetail.pharmacy.store_logo_url}
                  size="sm"
                />
                <div>
                  <h3 className="text-sm font-extrabold sm:text-base">
                    {selectedDetail.pharmacy.name}
                  </h3>
                  <p className="font-mono text-[11px] text-emerald-300">
                    /{selectedDetail.pharmacy.slug}/home • Owner:{" "}
                    {selectedDetail.pharmacy.owner_email ||
                      selectedDetail.pharmacy.owner_username ||
                      "—"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-5 text-xs">
              {!selectedDetail.pharmacy.is_active && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900">
                  <div className="flex items-start gap-2.5">
                    <ShieldBan className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                    <div>
                      <p className="font-extrabold">
                        Store Blocked — Public QR Code Disabled
                      </p>
                      <p className="mt-0.5 text-[11px] text-rose-800">
                        Scanning /{selectedDetail.pharmacy.slug}/home shows a Store Blocked message and hides all disclosures.
                        {selectedDetail.pharmacy.block_reason
                          ? ` Reason: ${selectedDetail.pharmacy.block_reason}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyStoreId === selectedDetail.pharmacy.id}
                    onClick={() =>
                      applyStoreBlockStatus(selectedDetail.pharmacy, true, "")
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Unblock Store</span>
                  </button>
                </div>
              )}

              {/* Quick Credentials, QR & Documents Strip */}
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    Counter QR &amp; Actions
                  </p>
                  {selectedDetail.pharmacy.qr_code_url ? (
                    <img
                      src={selectedDetail.pharmacy.qr_code_url}
                      alt="Counter QR"
                      className={`h-24 w-24 rounded-xl border bg-white p-1 object-contain ${
                        selectedDetail.pharmacy.is_active
                          ? "border-slate-200"
                          : "border-rose-300 opacity-50 grayscale"
                      }`}
                    />
                  ) : (
                    <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                      <QrCode className="h-8 w-8" />
                    </div>
                  )}
                  {!selectedDetail.pharmacy.is_active && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-800">
                      <ShieldBan className="h-3 w-3" />
                      <span>QR Disabled</span>
                    </span>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(modalActionBusy)}
                      onClick={handleModalRegenerateQr}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                    >
                      <QrCode className="h-3 w-3" />
                      <span>Regenerate QR</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(modalActionBusy)}
                      onClick={handleModalSendEmail}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <Mail className="h-3 w-3" />
                      <span>Email Owner</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEmailComposerForStore(selectedDetail.pharmacy)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                    >
                      <Send className="h-3 w-3" />
                      <span>Custom Info Mail</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openOcrForStore(selectedDetail.pharmacy)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                    >
                      <Camera className="h-3 w-3" />
                      <span>OCR Stock Update</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    Drug License Document
                  </p>
                  {selectedDetail.pharmacy.license_document_url ? (
                    <>
                      {isImageUrl(selectedDetail.pharmacy.license_document_url) && (
                        <img
                          src={selectedDetail.pharmacy.license_document_url}
                          alt="License document"
                          className="h-24 w-full rounded-xl border border-slate-200 bg-white object-contain"
                        />
                      )}
                      <a
                        href={selectedDetail.pharmacy.license_document_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-teal-700 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open License File</span>
                      </a>
                    </>
                  ) : (
                    <p className="text-slate-400">No document uploaded</p>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    Appointed Pharmacist
                  </p>
                  {selectedDetail.pharmacy.active_pharmacist ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <PharmacistAvatar
                          name={selectedDetail.pharmacy.active_pharmacist.name}
                          photoUrl={selectedDetail.pharmacy.active_pharmacist.photo_url}
                        />
                        <div>
                          <p className="font-extrabold text-slate-900">
                            {selectedDetail.pharmacy.active_pharmacist.name}
                          </p>
                          <p className="font-mono text-[11px] text-emerald-800">
                            {selectedDetail.pharmacy.active_pharmacist.registration_no}
                          </p>
                        </div>
                      </div>
                      {selectedDetail.pharmacy.active_pharmacist.certificate_doc_url && (
                        <a
                          href={
                            selectedDetail.pharmacy.active_pharmacist
                              .certificate_doc_url
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Open Pharmacist Cert</span>
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-slate-400">No pharmacist linked</p>
                  )}
                </div>
              </div>

              {/* Edit Store Form */}
              <form onSubmit={handleSaveModalEdit} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-slate-700">
                      Pharmacy Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editDraft.name}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, name: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Hospital Name
                    </label>
                    <input
                      type="text"
                      value={editDraft.hospital_name}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          hospital_name: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Drug License Number
                    </label>
                    <input
                      type="text"
                      required
                      value={editDraft.license_no}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, license_no: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Second Drug License Number
                    </label>
                    <input
                      type="text"
                      value={editDraft.second_license_no}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          second_license_no: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Category
                    </label>
                    <select
                      value={editDraft.pharmacy_type}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          pharmacy_type: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="RETAIL">Retail Medical Store</option>
                      <option value="HOSPITAL">Hospital / In-Patient Pharmacy</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Subscription Plan
                    </label>
                    <select
                      value={editDraft.plan_type}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, plan_type: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="TRIAL">{planLabels.TRIAL}</option>
                      <option value="RETAIL_ANNUAL">{planLabels.RETAIL_ANNUAL}</option>
                      <option value="HOSPITAL_ANNUAL">{planLabels.HOSPITAL_ANNUAL}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      License Holder Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editDraft.license_holder_name}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          license_holder_name: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      Phone
                    </label>
                    <input
                      type="text"
                      required
                      value={editDraft.phone}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, phone: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      District
                    </label>
                    <input
                      type="text"
                      required
                      value={editDraft.district}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, district: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">
                      PIN Code
                    </label>
                    <input
                      type="text"
                      value={editDraft.pincode}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, pincode: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Premises Address
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={editDraft.address}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, address: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={editDraft.is_active}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            is_active: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                      />
                      <span>Store Active (Uncheck to Block Store &amp; Disable QR)</span>
                    </label>
                  </div>

                  {!editDraft.is_active && (
                    <div>
                      <label className="block font-bold text-rose-800">
                        Block Reason (Shown on Blocked QR Screen)
                      </label>
                      <input
                        type="text"
                        value={editDraft.block_reason}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            block_reason: e.target.value,
                          })
                        }
                        placeholder="e.g. Weekly stock update overdue / Subscription payment pending"
                        className="mt-1 w-full rounded-xl border border-rose-300 bg-rose-50/50 px-3 py-2 text-slate-900 focus:border-rose-600 focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {confirmDeleteId === selectedDetail.pharmacy.id ? (
                      <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5">
                        <span className="font-bold text-rose-800">
                          Confirm delete?
                        </span>
                        <button
                          type="button"
                          disabled={modalActionBusy === "delete"}
                          onClick={() =>
                            handleDeleteStore(selectedDetail.pharmacy.id)
                          }
                          className="rounded-lg bg-rose-700 px-2.5 py-1 font-bold text-white hover:bg-rose-800"
                        >
                          Yes, Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId(selectedDetail.pharmacy.id)
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Store</span>
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 font-extrabold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      {savingEdit ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      <span>Save Changes</span>
                    </button>
                  </div>
                </div>
              </form>

              {/* Store Medicines Snapshot */}
              <div className="border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="font-extrabold text-slate-900">
                    Listed Medicines Snapshot ({selectedDetail.medicines?.length || 0})
                  </h4>
                  {detailLoading && (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                  )}
                </div>
                {(selectedDetail.medicines || []).length > 0 ? (
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="sticky top-0 bg-slate-50 font-bold text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Brand</th>
                          <th className="px-3 py-2">Manufacturer</th>
                          <th className="px-3 py-2 text-right">PTR</th>
                          <th className="px-3 py-2 text-right">PTC</th>
                          <th className="px-3 py-2 text-center">Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedDetail.medicines.slice(0, 50).map((m) => (
                          <tr key={m.id}>
                            <td className="px-3 py-1.5 font-bold text-slate-900">
                              {m.brand_name}
                            </td>
                            <td className="px-3 py-1.5 text-slate-600">
                              {m.manufacturer_name}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">
                              ₹{m.ptr_price}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono font-bold text-emerald-800">
                              ₹{m.ptc_price}
                            </td>
                            <td className="px-3 py-1.5 text-center">
                              {m.in_stock ? "Available" : "Out"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    {detailLoading
                      ? "Loading store medicines..."
                      : "No medicines listed for this store yet."}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Block Store Confirmation Modal */}
      {blockTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleConfirmBlockStore}
            className="w-full max-w-md space-y-4 rounded-3xl border border-rose-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                <ShieldBan className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Block Store &amp; Disable QR Code
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Blocking{" "}
                  <span className="font-bold text-slate-900">
                    {blockTarget.name}
                  </span>{" "}
                  will immediately disable{" "}
                  <span className="font-mono font-bold text-rose-700">
                    /{blockTarget.slug}/home
                  </span>{" "}
                  and prevent owner dashboard login until unblocked.
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-bold text-slate-700">
                Block Reason (Optional — shown when QR is scanned)
              </label>
              <input
                type="text"
                value={blockReasonInput}
                onChange={(e) => setBlockReasonInput(e.target.value)}
                placeholder="e.g. Subscription renewal pending / License check"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-rose-600 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  "Subscription payment pending",
                  "Weekly stock update overdue",
                  "Drug license verification pending",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBlockReasonInput(preset)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setBlockTarget(null);
                  setBlockReasonInput("");
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyStoreId === blockTarget.id}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 font-extrabold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                {busyStoreId === blockTarget.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldBan className="h-3.5 w-3.5" />
                )}
                <span>Block Store (Disable QR)</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
