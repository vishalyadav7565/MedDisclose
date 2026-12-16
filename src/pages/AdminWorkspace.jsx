import React, { useCallback, useEffect, useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  LogOut,
  Mail,
  QrCode,
  Settings2,
  Shield,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getPublicBaseUrl } from "../lib/supabase";
import {
  addMedicine,
  addMedicinesBatch,
  bulkUploadMedicinesFile,
  checkSlugAvailable,
  createStoreProfile,
  deleteMedicine,
  fetchMyStore,
  fetchStoreInbox,
  normalizeSlug,
  regenerateStoreQr,
  sendPortalEmailToOwner,
  toggleMedicineStock,
  updateOrderStatus,
  updatePrescriptionStatus,
  updateStoreProfile,
  uploadPharmacistPhoto,
} from "../services/pharmacyService";
import { PharmacyAdminPanel } from "../components/PharmacyAdminPanel";
import { CounterQrPoster } from "../components/CounterQrPoster";
import { BlockedSupportBox } from "../components/BlockedSupportBox";
import { StoreLogo } from "../components/StoreLogo";

const PENDING_STORE_STORAGE_KEY = "upfsda_pending_store_onboarding";

function CompleteStoreOnboarding({ user, onCompleted }) {
  const [pharmacyName, setPharmacyName] = useState("");
  const [hospitalName, setHospitalName] = useState("");
  const [slug, setSlug] = useState("");
  const [drugLicenseNumber, setDrugLicenseNumber] = useState("");
  const [secondDrugLicenseNumber, setSecondDrugLicenseNumber] = useState("");
  const [licenseHolderName, setLicenseHolderName] = useState("");
  const [phone, setPhone] = useState("");
  const [premisesAddress, setPremisesAddress] = useState("");
  const [pharmacistName, setPharmacistName] = useState("");
  const [pharmacistRegNo, setPharmacistRegNo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const cleanSlug = normalizeSlug(slug);
    if (cleanSlug.length < 3) {
      setError("Store URL Slug must be at least 3 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const available = await checkSlugAvailable(cleanSlug);
      if (!available) {
        setError(`Slug "${cleanSlug}" is already taken.`);
        setSubmitting(false);
        return;
      }
      const created = await createStoreProfile(user.id, {
        slug: cleanSlug,
        pharmacyName,
        hospitalName,
        drugLicenseNumber,
        secondDrugLicenseNumber,
        licenseHolderName,
        phone,
        email: user.email || "",
        premisesAddress,
        pharmacistName,
        pharmacistRegNo,
      });
      onCompleted(created);
    } catch (err) {
      setError(err?.message || "Could not create store profile.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-lg font-extrabold text-slate-900">
          Complete Your Pharmacy Store Setup
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Signed in as <span className="font-bold">{user.email}</span>. Add your
          pharmacy &amp; license details to activate your public QR portal.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-bold text-slate-700">
                Pharmacy Name *
              </label>
              <input
                type="text"
                required
                value={pharmacyName}
                onChange={(e) => {
                  setPharmacyName(e.target.value);
                  if (!slug) setSlug(normalizeSlug(e.target.value));
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Hospital Name (Optional — if under a Hospital)
              </label>
              <input
                type="text"
                value={hospitalName}
                onChange={(e) => setHospitalName(e.target.value)}
                placeholder="e.g. Bhagwati Multispeciality Hospital"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Public URL Slug *
              </label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(normalizeSlug(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Drug License Number *
              </label>
              <input
                type="text"
                required
                value={drugLicenseNumber}
                onChange={(e) => setDrugLicenseNumber(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Second Drug License Number (Optional)
              </label>
              <input
                type="text"
                value={secondDrugLicenseNumber}
                onChange={(e) => setSecondDrugLicenseNumber(e.target.value)}
                placeholder="e.g. UP-32-20/21-2026-1234"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                License Holder Name *
              </label>
              <input
                type="text"
                required
                value={licenseHolderName}
                onChange={(e) => setLicenseHolderName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Contact Phone *
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Appointed Pharmacist Name *
              </label>
              <input
                type="text"
                required
                value={pharmacistName}
                onChange={(e) => setPharmacistName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Pharmacist Reg. No. *
              </label>
              <input
                type="text"
                required
                value={pharmacistRegNo}
                onChange={(e) => setPharmacistRegNo(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700">
                Premises Address *
              </label>
              <input
                type="text"
                required
                value={premisesAddress}
                onChange={(e) => setPremisesAddress(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Activate Pharmacy Portal</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export function AdminWorkspace() {
  const { user, loading: authLoading, authMode, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [store, setStore] = useState(null);
  const [loadingStore, setLoadingStore] = useState(true);
  const [storeError, setStoreError] = useState("");
  const [copied, setCopied] = useState(false);
  const [welcomeBannerOpen, setWelcomeBannerOpen] = useState(
    () => searchParams.get("welcome") === "1"
  );
  const [welcomeEmailStatus, setWelcomeEmailStatus] = useState("");

  const [inbox, setInbox] = useState({ prescriptions: [], orders: [] });
  const [inboxLoading, setInboxLoading] = useState(false);

  const isStandeeView = location.pathname.endsWith("/standee");

  const loadInbox = useCallback(async (storeId) => {
    setInboxLoading(true);
    try {
      const data = await fetchStoreInbox(storeId);
      setInbox(data);
    } catch {
      // Non-fatal if inbox tables aren't queried cleanly
    } finally {
      setInboxLoading(false);
    }
  }, []);

  const refreshStore = useCallback(async () => {
    if (!user) return;
    try {
      const latest = await fetchMyStore(user.id);
      if (latest) {
        setStore(latest);
      }
    } catch {
      // Ignore silent refresh failures
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingStore(true);
    setStoreError("");

    (async () => {
      try {
        let myStore = await fetchMyStore(user.id);
        if (!myStore) {
          const pendingRaw = localStorage.getItem(PENDING_STORE_STORAGE_KEY);
          if (pendingRaw) {
            const pending = JSON.parse(pendingRaw);
            myStore = await createStoreProfile(user.id, pending);
            localStorage.removeItem(PENDING_STORE_STORAGE_KEY);
          }
        }
        if (!active) return;
        setStore(myStore);
        if (myStore) {
          loadInbox(myStore.id);
        }
      } catch (err) {
        if (!active) return;
        setStoreError(err?.message || "Failed to load your store.");
      } finally {
        if (active) setLoadingStore(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [user, loadInbox]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f6f5]">
        <Loader2 className="h-7 w-7 animate-spin text-teal-700" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const publicUrl = store ? `${getPublicBaseUrl()}/${store.slug}/home` : "";
  const backpanelUrl = `${getPublicBaseUrl()}/admin`;

  const handleCopyUrl = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveStoreDetails = async (draft) => {
    const updatedRow = await updateStoreProfile(store.id, draft);
    setStore((prev) => ({
      ...prev,
      slug: updatedRow.slug || prev.slug,
      pharmacyName: updatedRow.pharmacy_name,
      pharmacyType: updatedRow.pharmacy_type,
      pharmacyTypeCode: updatedRow.pharmacy_type_code || prev.pharmacyTypeCode,
      hospitalName: updatedRow.hospital_name ?? prev.hospitalName ?? "",
      drugLicenseNumber: updatedRow.drug_license_number,
      secondDrugLicenseNumber:
        updatedRow.second_drug_license_number ?? prev.secondDrugLicenseNumber ?? "",
      licenseHolderName: updatedRow.license_holder_name,
      licenseDocumentUrl:
        updatedRow.license_document_url ?? prev.licenseDocumentUrl,
      storeLogoUrl: updatedRow.store_logo_url ?? prev.storeLogoUrl ?? "",
      hospitalLogoUrl:
        updatedRow.hospital_logo_url ?? prev.hospitalLogoUrl ?? "",
      pincode: updatedRow.pincode ?? prev.pincode,
      district: updatedRow.district ?? prev.district,
      state: updatedRow.state ?? prev.state,
      phone: updatedRow.phone,
      email: updatedRow.email,
      timings: updatedRow.timings,
      premisesAddress: updatedRow.premises_address,
      qrCodeUrl: updatedRow.qr_code_url ?? prev.qrCodeUrl,
    }));
  };

  const handleSavePharmacistDetails = async (draft) => {
    const updatedRow = await updateStoreProfile(store.id, {
      pharmacistName: draft.name,
      pharmacistRegNo: draft.registrationNumber,
      pharmacistQualification: draft.qualification,
      pharmacistPhotoUrl: draft.photoUrl,
      pharmacistCertificateFile: draft.certificateFile,
    });
    setStore((prev) => ({
      ...prev,
      pharmacist: {
        ...prev.pharmacist,
        name: updatedRow.pharmacist_name,
        registrationNumber: updatedRow.pharmacist_reg_no,
        qualification: updatedRow.pharmacist_qualification,
        photoUrl: updatedRow.pharmacist_photo_url,
        certificateUrl:
          updatedRow.pharmacist_certificate_url ??
          prev.pharmacist.certificateUrl,
      },
    }));
  };

  const handleRegenerateQr = async () => {
    const res = await regenerateStoreQr();
    if (res?.qrCodeUrl) {
      setStore((prev) => ({ ...prev, qrCodeUrl: res.qrCodeUrl }));
    }
    return res;
  };

  const handleSendPortalEmail = async (overrideEmail = "") => {
    const res = await sendPortalEmailToOwner(
      overrideEmail || store?.email || user?.email || ""
    );
    setWelcomeEmailStatus(res?.detail || "Portal & QR email sent!");
    return res;
  };

  const handleBulkUploadFile = async (file) => {
    const summary = await bulkUploadMedicinesFile(file);
    if (!summary) return null;
    const refreshed = await fetchMyStore(user.id);
    if (refreshed) {
      setStore(refreshed);
    }
    return summary;
  };

  const handleUploadPharmacistPhoto = async (file) => {
    const photoUrl = await uploadPharmacistPhoto(store.id, file);
    setStore((prev) => ({
      ...prev,
      pharmacist: { ...prev.pharmacist, photoUrl },
    }));
  };

  const handleAddMedicine = async (med) => {
    const created = await addMedicine(store.id, med);
    setStore((prev) => ({
      ...prev,
      lastUpdated: new Date(),
      medicines: [created, ...prev.medicines],
    }));
  };

  const handleAddMedicinesBatch = async (batch) => {
    const created = await addMedicinesBatch(store.id, batch);
    setStore((prev) => ({
      ...prev,
      lastUpdated: new Date(),
      medicines: [...created, ...prev.medicines],
    }));
  };

  const handleToggleStockStatus = async (medId, currentStatus) => {
    const updated = await toggleMedicineStock(medId, currentStatus);
    setStore((prev) => ({
      ...prev,
      lastUpdated: new Date(),
      medicines: prev.medicines.map((m) => (m.id === medId ? updated : m)),
    }));
  };

  const handleDeleteMedicine = async (medId) => {
    await deleteMedicine(medId);
    setStore((prev) => ({
      ...prev,
      lastUpdated: new Date(),
      medicines: prev.medicines.filter((m) => m.id !== medId),
    }));
  };

  const handleUpdateRxStatus = async (id, status) => {
    await updatePrescriptionStatus(id, status);
    setInbox((prev) => ({
      ...prev,
      prescriptions: prev.prescriptions.map((r) =>
        r.id === id ? { ...r, status } : r
      ),
    }));
  };

  const handleUpdateOrderStatus = async (id, status) => {
    await updateOrderStatus(id, status);
    setInbox((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === id ? { ...o, status } : o)),
    }));
  };

  return (
    <div className="min-h-screen bg-[#f3f6f5] text-slate-900">
      {/* Authenticated Admin Header */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-800 bg-slate-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5 px-3 py-2.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-3">
            <Link to="/admin" className="flex items-center gap-2.5">
              {store?.storeLogoUrl ? (
                <StoreLogo
                  storeName={store.pharmacyName}
                  logoUrl={store.storeLogoUrl}
                  size="sm"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
                  <Shield className="h-4 w-4 text-emerald-100" />
                </span>
              )}
              <div>
                <div className="text-xs font-extrabold tracking-tight text-white sm:text-sm">
                  {store ? store.pharmacyName : "UPFSDA Store Admin"}
                  {store?.hospitalName ? ` • ${store.hospitalName}` : ""}
                </div>
                <div className="text-[11px] font-medium text-slate-400">
                  {user.email}
                </div>
              </div>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {store && (
              <>
                <Link
                  to="/admin"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    !isStandeeView
                      ? "bg-teal-600 text-white"
                      : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Dashboard</span>
                </Link>

                <Link
                  to="/admin/standee"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    isStandeeView
                      ? "bg-teal-600 text-white"
                      : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>QR Standee</span>
                </Link>

                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  <span>{copied ? "Copied!" : "Copy QR Link"}</span>
                </button>

                <a
                  href={`/${store.slug}/home`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-900"
                >
                  <span>Public Page</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="pb-10">
        {loadingStore ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-slate-600">
            <Loader2 className="h-7 w-7 animate-spin text-teal-700" />
            <p className="text-xs font-bold">Loading your pharmacy portal...</p>
          </div>
        ) : storeError ? (
          <div className="mx-auto mt-8 max-w-lg space-y-4 rounded-3xl border border-rose-200 bg-white p-6 text-center text-xs text-rose-800 shadow-sm">
            <div>
              <p className="text-sm font-extrabold">
                {storeError.toLowerCase().includes("blocked")
                  ? "Store Blocked — QR Code Disabled"
                  : "Error Loading Store"}
              </p>
              <p className="mt-1.5 leading-relaxed">{storeError}</p>
            </div>
            {storeError.toLowerCase().includes("blocked") && (
              <BlockedSupportBox
                compact
                title="Contact ReconMart Support Team"
                description="Your pharmacy store is currently blocked by platform administration. Reach out to support to reactivate your QR portal."
              />
            )}
          </div>
        ) : !store ? (
          <CompleteStoreOnboarding
            user={user}
            onCompleted={(created) => setStore(created)}
          />
        ) : (
          <>
            {welcomeBannerOpen && !isStandeeView && (
              <div className="mx-auto mt-4 max-w-6xl px-3 sm:px-6">
                <div className="rounded-3xl border border-emerald-300 bg-gradient-to-r from-emerald-50 via-white to-teal-50 p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white">
                        <CheckCircle2 className="h-5 w-5" />
                      </span>
                      <div>
                        <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                          Welcome to Your Pharmacy Backpanel! Portal &amp; QR
                          Code Created
                        </h2>
                        <p className="mt-1 text-xs text-slate-600">
                          Your store{" "}
                          <span className="font-bold text-slate-900">
                            {store.pharmacyName}
                          </span>{" "}
                          is active. We sent your Backpanel link, Public QR URL,
                          and Counter QR PNG to{" "}
                          <span className="font-bold text-emerald-800">
                            {store.email || user.email}
                          </span>
                          .
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                          <Link
                            to="/admin/standee"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 font-bold text-white hover:bg-emerald-800"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span>Generate &amp; Print Counter QR</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleSendPortalEmail()}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 font-bold text-emerald-900 hover:bg-emerald-50"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>Resend QR &amp; Backpanel Email</span>
                          </button>
                          <a
                            href={`/${store.slug}/home`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <span>View Public Page</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                        {welcomeEmailStatus && (
                          <p className="mt-2 text-xs font-bold text-emerald-800">
                            {welcomeEmailStatus}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setWelcomeBannerOpen(false);
                        searchParams.delete("welcome");
                        setSearchParams(searchParams, { replace: true });
                      }}
                      aria-label="Dismiss welcome banner"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {isStandeeView ? (
              <CounterQrPoster
                store={store}
                onRegenerateQr={
                  authMode === "django" ? handleRegenerateQr : undefined
                }
                onSendPortalEmail={handleSendPortalEmail}
              />
            ) : (
              <PharmacyAdminPanel
                store={store}
                lastUpdated={store.lastUpdated || new Date()}
                onSaveStoreDetails={handleSaveStoreDetails}
                onSavePharmacistDetails={handleSavePharmacistDetails}
                onUploadPharmacistPhoto={handleUploadPharmacistPhoto}
                onAddMedicine={handleAddMedicine}
                onAddMedicinesBatch={handleAddMedicinesBatch}
                onBulkUploadFile={
                  authMode === "django" ? handleBulkUploadFile : undefined
                }
                onToggleStockStatus={handleToggleStockStatus}
                onDeleteMedicine={handleDeleteMedicine}
                onRegenerateQr={
                  authMode === "django" ? handleRegenerateQr : undefined
                }
                onSendPortalEmail={handleSendPortalEmail}
                inbox={inbox}
                inboxLoading={inboxLoading}
                onRefreshInbox={() => loadInbox(store.id)}
                onUpdatePrescriptionStatus={handleUpdateRxStatus}
                onUpdateOrderStatus={handleUpdateOrderStatus}
                onRefreshStore={refreshStore}
                publicUrl={publicUrl}
                backpanelUrl={backpanelUrl}
                isSlugImmutable={authMode === "django"}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
