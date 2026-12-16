import React, { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mail,
  Package,
  PlusCircle,
  QrCode,
  Receipt,
  RefreshCw,
  Save,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import { PharmacistAvatar } from "./PharmacistAvatar";
import { PharmacyManagementHub } from "./PharmacyManagementHub";
import { StoreLogo } from "./StoreLogo";
import { lookupIndianPincode } from "../services/pincodeService";
import {
  MEDICINE_CATEGORIES,
  WEEKLY_CSV_SAMPLE_BATCH,
  formatCurrencyINR,
  formatExpiryDate,
  formatTimestampIST,
  isImageUrl,
} from "../data/sampleData";

const CATEGORY_OPTIONS = MEDICINE_CATEGORIES.filter(
  (c) => c !== "All Medicines"
);

const EMPTY_FORM = {
  manufacturerName: "",
  brandName: "",
  genericName: "",
  batchNumber: "",
  expiryDate: "",
  category: CATEGORY_OPTIONS[0],
  ptr: "",
  ptc: "",
  mrp: "",
  stockStatus: "Available",
};

function parseCsvRows(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitCols = (line) =>
    line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));

  const rows = [];
  const firstCols = splitCols(lines[0]);
  const headerLower = lines[0].toLowerCase();
  const hasHeader =
    headerLower.includes("manufacturer") || headerLower.includes("brand");
  const startIndex = hasHeader ? 1 : 0;

  const colIndex = {};
  if (hasHeader) {
    firstCols.forEach((h, idx) => {
      const key = h.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (key.includes("manufacturer") || key === "company" || key === "mfg")
        colIndex.manufacturer = idx;
      else if (key.includes("brand") || key === "itemname" || key === "medicine")
        colIndex.brand = idx;
      else if (key.includes("generic") || key === "salt" || key === "composition")
        colIndex.generic = idx;
      else if (key.includes("batch") || key.includes("lot"))
        colIndex.batch = idx;
      else if (key.includes("exp"))
        colIndex.expiry = idx;
      else if (key === "ptr" || key.includes("ptrprice"))
        colIndex.ptr = idx;
      else if (key === "ptc" || key.includes("ptcprice"))
        colIndex.ptc = idx;
      else if (key === "mrp" || key.includes("mrpprice") || key.includes("maximumretailprice"))
        colIndex.mrp = idx;
      else if (key.includes("stock") || key === "status" || key === "availability")
        colIndex.stock = idx;
      else if (key.includes("category"))
        colIndex.category = idx;
    });
  }

  for (let i = startIndex; i < lines.length; i += 1) {
    const cols = splitCols(lines[i]);
    if (cols.length < 5) continue;

    const manufacturerName = hasHeader && colIndex.manufacturer !== undefined ? cols[colIndex.manufacturer] : cols[0];
    const brandName = hasHeader && colIndex.brand !== undefined ? cols[colIndex.brand] : cols[1];
    const genericName = hasHeader && colIndex.generic !== undefined ? cols[colIndex.generic] : cols[2];
    const batchNumber = hasHeader && colIndex.batch !== undefined ? (cols[colIndex.batch] || "") : "";
    const expiryDate = hasHeader && colIndex.expiry !== undefined ? (cols[colIndex.expiry] || "") : "";
    const ptrRaw = hasHeader && colIndex.ptr !== undefined ? cols[colIndex.ptr] : cols[3];
    const ptcRaw = hasHeader && colIndex.ptc !== undefined ? cols[colIndex.ptc] : cols[4];
    const mrpRaw = hasHeader && colIndex.mrp !== undefined ? cols[colIndex.mrp] : "";
    const stockRaw = hasHeader && colIndex.stock !== undefined ? cols[colIndex.stock] : cols[5];
    const categoryRaw = hasHeader && colIndex.category !== undefined ? cols[colIndex.category] : cols[6];

    const ptr = parseFloat(ptrRaw);
    const ptc = parseFloat(ptcRaw);
    const mrpParsed = mrpRaw ? parseFloat(mrpRaw) : null;
    const mrp =
      mrpParsed !== null && !Number.isNaN(mrpParsed) && mrpParsed > 0
        ? mrpParsed
        : null;
    if (!manufacturerName || !brandName || !genericName) continue;
    if (Number.isNaN(ptr) || Number.isNaN(ptc) || ptr <= 0 || ptc <= 0) continue;

    const stockNormalized =
      stockRaw && stockRaw.toLowerCase().includes("out")
        ? "Out of Stock"
        : "Available";

    const matchedCategory =
      CATEGORY_OPTIONS.find(
        (c) => c.toLowerCase() === (categoryRaw || "").toLowerCase()
      ) || "Antibiotics & IV";

    rows.push({
      manufacturerName,
      brandName,
      genericName,
      batchNumber,
      expiryDate,
      category: matchedCategory,
      ptr,
      ptc,
      mrp,
      stockStatus: stockNormalized,
    });
  }
  return rows;
}

export function PharmacyAdminPanel({
  store,
  lastUpdated,
  onSaveStoreDetails,
  onSavePharmacistDetails,
  onUploadPharmacistPhoto,
  onAddMedicine,
  onAddMedicinesBatch,
  onBulkUploadFile,
  onToggleStockStatus,
  onDeleteMedicine,
  onRegenerateQr,
  onSendPortalEmail,
  inbox = { prescriptions: [], orders: [] },
  inboxLoading = false,
  onRefreshInbox,
  onUpdatePrescriptionStatus,
  onUpdateOrderStatus,
  onRefreshStore,
  publicUrl,
  backpanelUrl,
  isSlugImmutable = false,
}) {
  const [adminTab, setAdminTab] = useState("stock"); // "stock" | "erp" | "profile" | "inbox"
  const [erpInitialSection, setErpInitialSection] = useState("billing");
  const [form, setForm] = useState(EMPTY_FORM);
  const [stockSearch, setStockSearch] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [copiedLink, setCopiedLink] = useState("");
  const [pinLookupBusy, setPinLookupBusy] = useState(false);

  // Local draft forms for explicit Save
  const [storeDraft, setStoreDraft] = useState({
    pharmacyName: store.pharmacyName,
    pharmacyType: store.pharmacyType,
    pharmacyTypeCode:
      store.pharmacyTypeCode ||
      (String(store.pharmacyType || "").toLowerCase().includes("hospital")
        ? "HOSPITAL"
        : "RETAIL"),
    hospitalName: store.hospitalName || "",
    slug: store.slug,
    drugLicenseNumber: store.drugLicenseNumber,
    secondDrugLicenseNumber: store.secondDrugLicenseNumber || "",
    licenseHolderName: store.licenseHolderName,
    pincode: store.pincode || "",
    district: store.district || "",
    state: store.state || "",
    phone: store.phone,
    email: store.email,
    timings: store.timings,
    premisesAddress: store.premisesAddress,
    licenseDocumentFile: null,
    storeLogoFile: null,
    hospitalLogoFile: null,
    clearStoreLogo: false,
    clearHospitalLogo: false,
  });

  const [pharmDraft, setPharmDraft] = useState({
    name: store.pharmacist.name,
    registrationNumber: store.pharmacist.registrationNumber,
    qualification: store.pharmacist.qualification,
    photoUrl: store.pharmacist.photoUrl,
    certificateFile: null,
  });

  const [licensePreviewUrl, setLicensePreviewUrl] = useState("");
  const [storeLogoPreviewUrl, setStoreLogoPreviewUrl] = useState("");
  const [hospitalLogoPreviewUrl, setHospitalLogoPreviewUrl] = useState("");
  const [pharmCertPreviewUrl, setPharmCertPreviewUrl] = useState("");

  useEffect(() => {
    if (!storeDraft.licenseDocumentFile || !storeDraft.licenseDocumentFile.type?.startsWith("image/")) {
      setLicensePreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(storeDraft.licenseDocumentFile);
    setLicensePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [storeDraft.licenseDocumentFile]);

  useEffect(() => {
    if (!storeDraft.storeLogoFile || !storeDraft.storeLogoFile.type?.startsWith("image/")) {
      setStoreLogoPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(storeDraft.storeLogoFile);
    setStoreLogoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [storeDraft.storeLogoFile]);

  useEffect(() => {
    if (!storeDraft.hospitalLogoFile || !storeDraft.hospitalLogoFile.type?.startsWith("image/")) {
      setHospitalLogoPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(storeDraft.hospitalLogoFile);
    setHospitalLogoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [storeDraft.hospitalLogoFile]);

  useEffect(() => {
    if (!pharmDraft.certificateFile || !pharmDraft.certificateFile.type?.startsWith("image/")) {
      setPharmCertPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(pharmDraft.certificateFile);
    setPharmCertPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pharmDraft.certificateFile]);

  useEffect(() => {
    setStoreDraft({
      pharmacyName: store.pharmacyName,
      pharmacyType: store.pharmacyType,
      pharmacyTypeCode:
        store.pharmacyTypeCode ||
        (String(store.pharmacyType || "").toLowerCase().includes("hospital")
          ? "HOSPITAL"
          : "RETAIL"),
      hospitalName: store.hospitalName || "",
      slug: store.slug,
      drugLicenseNumber: store.drugLicenseNumber,
      secondDrugLicenseNumber: store.secondDrugLicenseNumber || "",
      licenseHolderName: store.licenseHolderName,
      pincode: store.pincode || "",
      district: store.district || "",
      state: store.state || "",
      phone: store.phone,
      email: store.email,
      timings: store.timings,
      premisesAddress: store.premisesAddress,
      licenseDocumentFile: null,
      storeLogoFile: null,
      hospitalLogoFile: null,
      clearStoreLogo: false,
      clearHospitalLogo: false,
    });
    setPharmDraft({
      name: store.pharmacist.name,
      registrationNumber: store.pharmacist.registrationNumber,
      qualification: store.pharmacist.qualification,
      photoUrl: store.pharmacist.photoUrl,
      certificateFile: null,
    });
  }, [store]);

  const { pharmacist, medicines } = store;

  const filteredMedicines = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return medicines;
    return medicines.filter(
      (m) =>
        m.brandName.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.manufacturerName.toLowerCase().includes(q) ||
        (m.batchNumber || "").toLowerCase().includes(q)
    );
  }, [medicines, stockSearch]);

  const pendingInboxCount =
    inbox.prescriptions.filter((p) => p.status === "Pending").length +
    inbox.orders.filter((o) => o.status === "Pending").length;

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");

    const manufacturerName = form.manufacturerName.trim();
    const brandName = form.brandName.trim();
    const genericName = form.genericName.trim();
    const ptrNum = parseFloat(form.ptr);
    const ptcNum = parseFloat(form.ptc);
    const rawMrp = String(form.mrp || "").trim();
    const mrpNum = rawMrp ? parseFloat(rawMrp) : null;

    if (!manufacturerName || !brandName || !genericName) {
      setError("Please enter Manufacturer, Brand, and Generic Drug Name.");
      return;
    }
    if (Number.isNaN(ptrNum) || ptrNum <= 0) {
      setError("Please enter a valid PTR (Price to Retail / Hospital) > 0.");
      return;
    }
    if (Number.isNaN(ptcNum) || ptcNum <= 0) {
      setError("Please enter a valid PTC (Price to Consumer) > 0.");
      return;
    }
    if (rawMrp && (Number.isNaN(mrpNum) || mrpNum <= 0)) {
      setError("Please enter a valid MRP > 0.");
      return;
    }

    setBusyAction("add-med");
    try {
      await onAddMedicine({
        manufacturerName,
        brandName,
        genericName,
        batchNumber: form.batchNumber.trim(),
        expiryDate: form.expiryDate.trim(),
        category: form.category,
        ptr: ptrNum,
        ptc: ptcNum,
        mrp: mrpNum,
        stockStatus: form.stockStatus,
      });
      setForm(EMPTY_FORM);
      setSuccessMessage(
        `"${brandName}" saved to database & published on /${store.slug}/home.`
      );
    } catch (err) {
      setError(err?.message || "Failed to add medicine.");
    } finally {
      setBusyAction("");
    }
  };

  const handleSeedSampleBatch = async () => {
    setError("");
    setSuccessMessage("");
    setBusyAction("batch");
    try {
      await onAddMedicinesBatch(WEEKLY_CSV_SAMPLE_BATCH);
      setSuccessMessage(
        `Added ${WEEKLY_CSV_SAMPLE_BATCH.length} sample medicines to your store.`
      );
    } catch (err) {
      setError(err?.message || "Failed to add sample medicines.");
    } finally {
      setBusyAction("");
    }
  };

  const handleRealCsvFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setSuccessMessage("");

    if (onBulkUploadFile) {
      setBusyAction("csv");
      try {
        const res = await onBulkUploadFile(file);
        const total = res?.records_processed ?? 0;
        const created = res?.created_count ?? 0;
        const updated = res?.updated_count ?? 0;
        setSuccessMessage(
          `Processed ${total} items from "${file.name}" (${created} added, ${updated} updated) & refreshed Weekly Stock Updated timestamp!`
        );
        if (res?.errors?.length) {
          setError(res.errors.slice(0, 3).join(" | "));
        }
      } catch (err) {
        setError(err?.message || "Failed to import file.");
      } finally {
        setBusyAction("");
      }
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const parsed = parseCsvRows(String(reader.result || ""));
      if (parsed.length === 0) {
        setError(
          "Could not parse rows. Expected CSV columns: Manufacturer, Brand, Generic, PTR, PTC, Stock Status, Category (optional)"
        );
        return;
      }
      setBusyAction("csv");
      try {
        await onAddMedicinesBatch(parsed);
        setSuccessMessage(
          `Imported ${parsed.length} medicines from "${file.name}" & refreshed Weekly Stock Updated timestamp!`
        );
      } catch (err) {
        setError(err?.message || "Failed to import CSV batch.");
      } finally {
        setBusyAction("");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleAdminPincodeChange = async (rawVal) => {
    const clean = rawVal.replace(/\D/g, "").slice(0, 6);
    setStoreDraft((prev) => ({ ...prev, pincode: clean }));
    if (clean.length === 6) {
      setPinLookupBusy(true);
      try {
        const res = await lookupIndianPincode(clean);
        if (res) {
          setStoreDraft((prev) => ({
            ...prev,
            pincode: clean,
            district: res.district || prev.district,
            state: res.state || prev.state,
          }));
        }
      } catch {
        // Ignore lookup error in manual edit
      } finally {
        setPinLookupBusy(false);
      }
    }
  };

  const handleCopyText = async (key, text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(key);
      setTimeout(() => setCopiedLink(""), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSendEmailAction = async () => {
    if (!onSendPortalEmail) return;
    setError("");
    setSuccessMessage("");
    setBusyAction("send-email");
    try {
      const res = await onSendPortalEmail(storeDraft.email || store.email);
      setSuccessMessage(
        res?.detail || "Backpanel link & Counter QR Code sent to your email."
      );
    } catch (err) {
      setError(err?.message || "Could not send portal email.");
    } finally {
      setBusyAction("");
    }
  };

  const handleRegenQrAction = async () => {
    if (!onRegenerateQr) return;
    setError("");
    setSuccessMessage("");
    setBusyAction("regen-qr");
    try {
      await onRegenerateQr();
      setSuccessMessage("Counter QR Code regenerated successfully.");
    } catch (err) {
      setError(err?.message || "Could not regenerate QR code.");
    } finally {
      setBusyAction("");
    }
  };

  const handleDownloadSampleCsv = () => {
    const header =
      "Manufacturer Name,Brand Name,Generic Drug Name,Batch Number,Expiry Date,PTR,PTC,MRP,Stock Status,Category\n";
    const body = WEEKLY_CSV_SAMPLE_BATCH.map(
      (m) =>
        `"${m.manufacturerName}","${m.brandName}","${m.genericName}","${m.batchNumber || ""}","${m.expiryDate || ""}",${m.ptr},${m.ptc},${m.mrp ?? ""},${m.stockStatus},"${m.category}"`
    ).join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${store.slug}_weekly_stock_template.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveStoreForm = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");
    setBusyAction("save-store");
    try {
      await onSaveStoreDetails(storeDraft);
      setSuccessMessage("Store & license details saved successfully.");
    } catch (err) {
      setError(err?.message || "Failed to save store details.");
    } finally {
      setBusyAction("");
    }
  };

  const handleSavePharmacistForm = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");
    setBusyAction("save-pharm");
    try {
      await onSavePharmacistDetails(pharmDraft);
      setSuccessMessage("Pharmacist credentials saved successfully.");
    } catch (err) {
      setError(err?.message || "Failed to save pharmacist details.");
    } finally {
      setBusyAction("");
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setSuccessMessage("");
    setBusyAction("upload-photo");
    try {
      await onUploadPharmacistPhoto(file);
      setSuccessMessage("Pharmacist photo uploaded and published.");
    } catch (err) {
      setError(err?.message || "Failed to upload pharmacist photo.");
    } finally {
      setBusyAction("");
      e.target.value = "";
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 py-5 sm:px-6">
      {/* Header & Live Timestamp */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3.5">
          <StoreLogo
            storeName={store.pharmacyName}
            logoUrl={store.storeLogoUrl}
            size="md"
          />
          {store.hospitalLogoUrl && (
            <StoreLogo
              storeName={store.hospitalName || store.pharmacyName}
              logoUrl={store.hospitalLogoUrl}
              variant="hospital"
              size="md"
            />
          )}
          <div>
            <h1 className="text-base font-extrabold text-slate-900 sm:text-lg">
              {store.pharmacyName} — Store Admin Portal
            </h1>
            {store.hospitalName && (
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-bold text-teal-800">
                <Building2 className="h-3.5 w-3.5 text-teal-700" />
                <span>Under Hospital: {store.hospitalName}</span>
              </p>
            )}
            <p className="text-xs text-slate-500">
            Public disclosure page:{" "}
            <a
              href={`/${store.slug}/home`}
              target="_blank"
              rel="noreferrer"
              className="font-mono font-bold text-teal-700 hover:underline"
            >
              /{store.slug}/home
            </a>{" "}
            • {medicines.length} medicines listed
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
            <Clock className="h-4 w-4 text-emerald-700" />
            <span>Stock Updated: {formatTimestampIST(lastUpdated)}</span>
          </div>
        </div>
      </section>

      {/* Admin Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setAdminTab("stock")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            adminTab === "stock"
              ? "bg-teal-700 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Package className="h-4 w-4" />
          <span>Stock &amp; PTR/PTC List ({medicines.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setErpInitialSection("billing");
            setAdminTab("erp");
          }}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            adminTab === "erp"
              ? "bg-emerald-700 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Receipt className="h-4 w-4" />
          <span>Medical Software (Billing • Purchase • Expiry)</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab("profile")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            adminTab === "profile"
              ? "bg-teal-700 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Building2 className="h-4 w-4" />
          <span>Store &amp; Pharmacist Profile</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab("inbox")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            adminTab === "inbox"
              ? "bg-teal-700 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          <span>Rx &amp; Orders Inbox</span>
          {pendingInboxCount > 0 && (
            <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
              {pendingInboxCount}
            </span>
          )}
        </button>
      </div>

      {/* Global Success / Error Banner */}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{successMessage}</span>
          </div>
          {publicUrl && (
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 self-start rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-800 sm:self-auto"
            >
              <span>Open Public Page</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* TAB 1: STOCK & PRICE LIST */}
      {adminTab === "stock" && (
        <div className="space-y-5">
          {/* Weekly CSV / Excel Uploader Card */}
          <section className="rounded-2xl border border-teal-800/30 bg-gradient-to-r from-slate-900 via-teal-950 to-teal-900 p-4 text-white shadow-xs sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>UPFSDA Weekly Stock Uploader</span>
                </div>
                <h2 className="text-base font-extrabold">
                  Bulk Import Weekly Stock &amp; PTR/PTC Price Sheet (.CSV)
                </h2>
                <p className="text-xs text-teal-100/80">
                  Upload a CSV exported from your billing/ERP software to publish
                  medicines and automatically refresh the public compliance
                  timestamp.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition-colors hover:bg-emerald-400">
                  {busyAction === "csv" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  <span>Import .CSV / Excel</span>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls,text/csv"
                    className="hidden"
                    disabled={Boolean(busyAction)}
                    onChange={handleRealCsvFile}
                  />
                </label>

                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download CSV Template</span>
                </button>

                {medicines.length === 0 && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={handleSeedSampleBatch}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-950/60 px-3.5 py-2.5 text-xs font-bold text-emerald-200 transition-colors hover:bg-emerald-900"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Load 5 Sample Medicines</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Quick "Add Medicine" Form */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <PlusCircle className="h-5 w-5 text-emerald-700" />
              <h2 className="text-base font-extrabold text-slate-900">
                Add Medicine to Store Catalog
              </h2>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label
                    htmlFor="manufacturerName"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Manufacturer Name *
                  </label>
                  <input
                    id="manufacturerName"
                    type="text"
                    value={form.manufacturerName}
                    onChange={(e) =>
                      setForm({ ...form, manufacturerName: e.target.value })
                    }
                    placeholder="e.g. Sun Pharma Ltd."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="brandName"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Brand Name *
                  </label>
                  <input
                    id="brandName"
                    type="text"
                    value={form.brandName}
                    onChange={(e) =>
                      setForm({ ...form, brandName: e.target.value })
                    }
                    placeholder="e.g. Clavum 625 Tablet (10s)"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="genericName"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Generic Drug Name *
                  </label>
                  <input
                    id="genericName"
                    type="text"
                    value={form.genericName}
                    onChange={(e) =>
                      setForm({ ...form, genericName: e.target.value })
                    }
                    placeholder="e.g. Amoxycillin 500mg + Clavulanic Acid"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="medCategory"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Therapeutic Category
                  </label>
                  <select
                    id="medCategory"
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="batchNumber"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Batch Number
                  </label>
                  <input
                    id="batchNumber"
                    type="text"
                    value={form.batchNumber}
                    onChange={(e) =>
                      setForm({ ...form, batchNumber: e.target.value })
                    }
                    placeholder="e.g. AUG2604A"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="expiryDate"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Expiry Date
                  </label>
                  <input
                    id="expiryDate"
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) =>
                      setForm({ ...form, expiryDate: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ptr"
                      className="block text-xs font-bold text-slate-700"
                    >
                      PTR (₹) *
                    </label>
                    <input
                      id="ptr"
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.ptr}
                      onChange={(e) =>
                        setForm({ ...form, ptr: e.target.value })
                      }
                      placeholder="145.50"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ptc"
                      className="block text-xs font-bold text-slate-700"
                    >
                      PTC (₹) *
                    </label>
                    <input
                      id="ptc"
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.ptc}
                      onChange={(e) =>
                        setForm({ ...form, ptc: e.target.value })
                      }
                      placeholder="189.00"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="mrp"
                      className="block text-xs font-bold text-slate-700"
                    >
                      MRP (₹)
                    </label>
                    <input
                      id="mrp"
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.mrp}
                      onChange={(e) =>
                        setForm({ ...form, mrp: e.target.value })
                      }
                      placeholder="210.00"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="stockStatus"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Stock Status *
                    </label>
                    <select
                      id="stockStatus"
                      value={form.stockStatus}
                      onChange={(e) =>
                        setForm({ ...form, stockStatus: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="Available">Available</option>
                      <option value="Out of Stock">Out of Stock</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-end sm:col-span-2 lg:col-span-1">
                  <button
                    type="submit"
                    disabled={busyAction === "add-med"}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-teal-800 disabled:opacity-60"
                  >
                    {busyAction === "add-med" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <PlusCircle className="h-4 w-4" />
                    )}
                    <span>Add Medicine &amp; Publish</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Stock Status Management */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                  Store Stock Catalog ({filteredMedicines.length} of{" "}
                  {medicines.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Toggle Available / Out of Stock live on your public QR page.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Filter catalog..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            {filteredMedicines.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {medicines.length === 0
                  ? "No medicines added yet. Use the form above or import a CSV sheet to get started."
                  : "No medicines match your filter."}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredMedicines.map((med) => {
                  const isAvailable = med.stockStatus === "Available";
                  return (
                    <div
                      key={med.id}
                      className="flex flex-col gap-2.5 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {med.brandName}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            {med.category}
                          </span>
                          {med.batchNumber && (
                            <span className="rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-800 ring-1 ring-teal-200">
                              Batch: {med.batchNumber}
                            </span>
                          )}
                          {med.expiryDate && (
                            <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                              Exp: {formatExpiryDate(med.expiryDate)}
                            </span>
                          )}
                          <span className="text-xs text-slate-500">
                            • {med.manufacturerName}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          {med.genericName} — PTR: {formatCurrencyINR(med.ptr)}{" "}
                          | PTC: {formatCurrencyINR(med.ptc)}
                          {med.mrp != null && (
                            <> | MRP: {formatCurrencyINR(med.mrp)}</>
                          )}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onToggleStockStatus(med.id, med.stockStatus)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                            isAvailable
                              ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                              : "bg-rose-100 text-rose-800 hover:bg-rose-200"
                          }`}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>{med.stockStatus}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteMedicine(med.id)}
                          aria-label={`Remove ${med.brandName}`}
                          className="rounded-xl border border-slate-200 p-1.5 text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 1B: MEDICAL STORE MANAGEMENT SOFTWARE (BILLING, PURCHASE, EXPIRY, PARTY LEDGER) */}
      {adminTab === "erp" && (
        <PharmacyManagementHub
          store={store}
          medicines={medicines}
          onRefreshStore={onRefreshStore}
          initialSection={erpInitialSection}
        />
      )}

      {/* TAB 2: STORE & PHARMACIST PROFILE */}
      {adminTab === "profile" && (
        <div className="space-y-4">
          {/* QR Code, Backpanel Link & Email Delivery Card */}
          <section className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/80 via-white to-teal-50/70 p-4 shadow-xs sm:p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4">
                <div className="shrink-0 rounded-2xl border border-emerald-200 bg-white p-2 shadow-2xs">
                  {publicUrl ? (
                    <QRCodeSVG
                      value={publicUrl}
                      size={76}
                      level="H"
                      includeMargin={false}
                      imageSettings={
                        store.storeLogoUrl || store.hospitalLogoUrl
                          ? {
                              src: store.storeLogoUrl || store.hospitalLogoUrl,
                              height: 18,
                              width: 18,
                              excavate: true,
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <QrCode className="h-16 w-16 text-emerald-700" />
                  )}
                </div>
                <div className="space-y-1 text-xs">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                    Counter QR Code &amp; Backpanel Links
                  </p>
                  <p className="font-bold text-slate-900">
                    Public QR URL:{" "}
                    <span className="font-mono text-emerald-800">
                      {publicUrl}
                    </span>
                  </p>
                  <p className="text-slate-600">
                    Backpanel URL:{" "}
                    <span className="font-mono font-semibold text-slate-800">
                      {backpanelUrl || "/admin"}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleCopyText("backpanel", backpanelUrl)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold text-slate-800 hover:bg-slate-50"
                >
                  {copiedLink === "backpanel" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-emerald-700" />
                  )}
                  <span>
                    {copiedLink === "backpanel"
                      ? "Copied Backpanel"
                      : "Copy Backpanel Link"}
                  </span>
                </button>

                {onRegenerateQr && (
                  <button
                    type="button"
                    disabled={busyAction === "regen-qr"}
                    onClick={handleRegenQrAction}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 font-bold text-emerald-900 hover:bg-emerald-50 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        busyAction === "regen-qr" ? "animate-spin" : ""
                      }`}
                    />
                    <span>Generate QR</span>
                  </button>
                )}

                {onSendPortalEmail && (
                  <button
                    type="button"
                    disabled={busyAction === "send-email"}
                    onClick={handleSendEmailAction}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 font-extrabold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {busyAction === "send-email" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Mail className="h-3.5 w-3.5" />
                    )}
                    <span>Send QR &amp; Backpanel Mail</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Store Details Form */}
          <form
            onSubmit={handleSaveStoreForm}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-teal-800" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Store &amp; License Details
                </h2>
              </div>
              <button
                type="submit"
                disabled={busyAction === "save-store"}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {busyAction === "save-store" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Save Store</span>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">
                    Store Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={storeDraft.pharmacyName}
                    onChange={(e) =>
                      setStoreDraft({
                        ...storeDraft,
                        pharmacyName: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Store URL Slug {isSlugImmutable ? "(Permanent)" : "*"}
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={isSlugImmutable}
                    value={storeDraft.slug}
                    onChange={(e) => {
                      if (isSlugImmutable) return;
                      setStoreDraft({
                        ...storeDraft,
                        slug: e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9_-]/g, ""),
                      });
                    }}
                    className={`mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 focus:border-teal-600 focus:outline-none ${
                      isSlugImmutable ? "cursor-not-allowed bg-slate-100 text-slate-600" : ""
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">
                    Drug License Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={storeDraft.drugLicenseNumber}
                    onChange={(e) =>
                      setStoreDraft({
                        ...storeDraft,
                        drugLicenseNumber: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Second Drug License Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={storeDraft.secondDrugLicenseNumber}
                    onChange={(e) =>
                      setStoreDraft({
                        ...storeDraft,
                        secondDrugLicenseNumber: e.target.value,
                      })
                    }
                    placeholder="e.g. UP-32-20/21-2026-1234"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700">
                    License Holder Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={storeDraft.licenseHolderName}
                    onChange={(e) =>
                      setStoreDraft({
                        ...storeDraft,
                        licenseHolderName: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">
                    Pharmacy Category
                  </label>
                  <select
                    value={storeDraft.pharmacyTypeCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setStoreDraft({
                        ...storeDraft,
                        pharmacyTypeCode: code,
                        pharmacyType:
                          code === "HOSPITAL"
                            ? "Hospital / In-Patient Pharmacy"
                            : "Retail Medical Store",
                      });
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="RETAIL">Retail Medical Store</option>
                    <option value="HOSPITAL">
                      Hospital / In-Patient Pharmacy
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Public Email
                  </label>
                  <input
                    type="email"
                    value={storeDraft.email}
                    onChange={(e) =>
                      setStoreDraft({ ...storeDraft, email: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700">
                    Hospital Name{" "}
                    {storeDraft.pharmacyTypeCode === "HOSPITAL"
                      ? "(Under which Medical Store operates)"
                      : "(Optional — if Medical Store is inside / under a Hospital)"}
                  </label>
                  <input
                    type="text"
                    value={storeDraft.hospitalName}
                    onChange={(e) =>
                      setStoreDraft({
                        ...storeDraft,
                        hospitalName: e.target.value,
                      })
                    }
                    placeholder="e.g. Bhagwati Multispeciality Hospital"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">
                    Contact Phone *
                  </label>
                  <input
                    type="text"
                    required
                    value={storeDraft.phone}
                    onChange={(e) =>
                      setStoreDraft({ ...storeDraft, phone: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Opening Hours
                  </label>
                  <input
                    type="text"
                    value={storeDraft.timings}
                    onChange={(e) =>
                      setStoreDraft({ ...storeDraft, timings: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-bold text-slate-700">
                    PIN Code
                  </label>
                  <div className="relative mt-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={storeDraft.pincode}
                      onChange={(e) => handleAdminPincodeChange(e.target.value)}
                      placeholder="226001"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                    {pinLookupBusy && (
                      <Loader2 className="absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-teal-700" />
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    District
                  </label>
                  <input
                    type="text"
                    value={storeDraft.district}
                    onChange={(e) =>
                      setStoreDraft({ ...storeDraft, district: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    State
                  </label>
                  <input
                    type="text"
                    value={storeDraft.state}
                    onChange={(e) =>
                      setStoreDraft({ ...storeDraft, state: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Premises Address *
                </label>
                <textarea
                  rows={2}
                  required
                  value={storeDraft.premisesAddress}
                  onChange={(e) =>
                    setStoreDraft({
                      ...storeDraft,
                      premisesAddress: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Update Drug License Certificate / Photo (PDF / Image)
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-3">
                  {(licensePreviewUrl ||
                    isImageUrl(store.licenseDocumentUrl)) && (
                    <img
                      src={licensePreviewUrl || store.licenseDocumentUrl}
                      alt="Drug license certificate"
                      className="h-16 w-20 rounded-xl border border-teal-200 bg-slate-50 object-cover shadow-2xs"
                    />
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 font-bold text-teal-900 hover:bg-teal-100">
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <span>
                      {storeDraft.licenseDocumentFile
                        ? storeDraft.licenseDocumentFile.name
                        : "Choose License Photo / PDF"}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) =>
                        setStoreDraft({
                          ...storeDraft,
                          licenseDocumentFile: e.target.files?.[0] || null,
                        })
                      }
                    />
                  </label>
                  {store.licenseDocumentUrl && (
                    <a
                      href={store.licenseDocumentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-teal-700 hover:underline"
                    >
                      View Current License ↗
                    </a>
                  )}
                </div>
              </div>

              {/* Medical Store & Hospital Logos */}
              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <label className="block font-bold text-slate-700">
                    Medical Store Logo (JPG / PNG)
                  </label>
                  <div className="mt-2 flex items-center gap-3">
                    <StoreLogo
                      storeName={storeDraft.pharmacyName || store.pharmacyName}
                      logoUrl={
                        storeLogoPreviewUrl ||
                        (storeDraft.clearStoreLogo ? "" : store.storeLogoUrl)
                      }
                      size="md"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white hover:bg-teal-800">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {storeDraft.storeLogoFile ||
                          (store.storeLogoUrl && !storeDraft.clearStoreLogo)
                            ? "Change Logo"
                            : "Upload Logo"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            setStoreDraft({
                              ...storeDraft,
                              storeLogoFile: e.target.files?.[0] || null,
                              clearStoreLogo: false,
                            })
                          }
                        />
                      </label>
                      {(storeDraft.storeLogoFile ||
                        (store.storeLogoUrl && !storeDraft.clearStoreLogo)) && (
                        <button
                          type="button"
                          onClick={() =>
                            setStoreDraft({
                              ...storeDraft,
                              storeLogoFile: null,
                              clearStoreLogo: true,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <label className="block font-bold text-slate-700">
                    Hospital Logo (JPG / PNG)
                  </label>
                  <div className="mt-2 flex items-center gap-3">
                    <StoreLogo
                      storeName={
                        storeDraft.hospitalName ||
                        store.hospitalName ||
                        store.pharmacyName
                      }
                      logoUrl={
                        hospitalLogoPreviewUrl ||
                        (storeDraft.clearHospitalLogo ? "" : store.hospitalLogoUrl)
                      }
                      variant="hospital"
                      size="md"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white hover:bg-teal-800">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {storeDraft.hospitalLogoFile ||
                          (store.hospitalLogoUrl && !storeDraft.clearHospitalLogo)
                            ? "Change Logo"
                            : "Upload Logo"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            setStoreDraft({
                              ...storeDraft,
                              hospitalLogoFile: e.target.files?.[0] || null,
                              clearHospitalLogo: false,
                            })
                          }
                        />
                      </label>
                      {(storeDraft.hospitalLogoFile ||
                        (store.hospitalLogoUrl && !storeDraft.clearHospitalLogo)) && (
                        <button
                          type="button"
                          onClick={() =>
                            setStoreDraft({
                              ...storeDraft,
                              hospitalLogoFile: null,
                              clearHospitalLogo: true,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </form>

          {/* Pharmacist Details Form */}
          <form
            onSubmit={handleSavePharmacistForm}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-emerald-700" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Appointed Pharmacist &amp; Photo
                </h2>
              </div>
              <button
                type="submit"
                disabled={busyAction === "save-pharm"}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {busyAction === "save-pharm" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Save Pharmacist</span>
              </button>
            </div>

            <div className="mb-4 flex items-center gap-4 rounded-xl border border-slate-100 bg-slate-50 p-3">
              <PharmacistAvatar
                name={pharmDraft.name || pharmacist.name}
                photoUrl={pharmDraft.photoUrl}
              />
              <div className="space-y-1.5 text-xs">
                <p className="font-bold text-slate-900">Pharmacist Photo</p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800">
                    {busyAction === "upload-photo" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Upload Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={Boolean(busyAction)}
                      onChange={handlePhotoUpload}
                    />
                  </label>
                  {pharmDraft.photoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setPharmDraft({ ...pharmDraft, photoUrl: "" })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Clear Photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700">
                  Or Paste Pharmacist Photo URL
                </label>
                <input
                  type="url"
                  value={pharmDraft.photoUrl}
                  onChange={(e) =>
                    setPharmDraft({ ...pharmDraft, photoUrl: e.target.value })
                  }
                  placeholder="https://example.com/pharmacist-photo.jpg"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">
                    Pharmacist Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={pharmDraft.name}
                    onChange={(e) =>
                      setPharmDraft({ ...pharmDraft, name: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">
                    Council Registration No. *
                  </label>
                  <input
                    type="text"
                    required
                    value={pharmDraft.registrationNumber}
                    onChange={(e) =>
                      setPharmDraft({
                        ...pharmDraft,
                        registrationNumber: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Qualification / Council Subtitle
                </label>
                <input
                  type="text"
                  value={pharmDraft.qualification}
                  onChange={(e) =>
                    setPharmDraft({
                      ...pharmDraft,
                      qualification: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Update Pharmacist Certificate / Photo (PDF / Image)
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-3">
                  {(pharmCertPreviewUrl ||
                    isImageUrl(pharmacist.certificateUrl)) && (
                    <img
                      src={pharmCertPreviewUrl || pharmacist.certificateUrl}
                      alt="Pharmacist registration certificate"
                      className="h-16 w-20 rounded-xl border border-emerald-200 bg-slate-50 object-cover shadow-2xs"
                    />
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-900 hover:bg-emerald-100">
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <span>
                      {pharmDraft.certificateFile
                        ? pharmDraft.certificateFile.name
                        : "Choose Certificate Photo / PDF"}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) =>
                        setPharmDraft({
                          ...pharmDraft,
                          certificateFile: e.target.files?.[0] || null,
                        })
                      }
                    />
                  </label>
                  {pharmacist.certificateUrl && (
                    <a
                      href={pharmacist.certificateUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-emerald-700 hover:underline"
                    >
                      View Current Certificate ↗
                    </a>
                  )}
                </div>
              </div>
            </div>
          </form>
          </div>
        </div>
      )}

      {/* TAB 3: RX & ORDERS INBOX */}
      {adminTab === "inbox" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Customer Prescriptions &amp; Counter Orders
              </h2>
              <p className="text-xs text-slate-500">
                Requests submitted by patients scanning your counter QR code.
              </p>
            </div>
            {onRefreshInbox && (
              <button
                type="button"
                onClick={onRefreshInbox}
                disabled={inboxLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${inboxLoading ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Prescriptions */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <FileText className="h-4 w-4 text-teal-700" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Prescription Uploads ({inbox.prescriptions.length})
                </h3>
              </div>

              {inbox.prescriptions.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No prescription uploads yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {inbox.prescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="rounded-xl border border-slate-200 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {rx.patient_phone || "No phone"}
                        </span>
                        <select
                          value={rx.status}
                          onChange={(e) =>
                            onUpdatePrescriptionStatus?.(rx.id, e.target.value)
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-800"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Reviewed">Reviewed</option>
                          <option value="Fulfilled">Fulfilled</option>
                        </select>
                      </div>
                      {rx.note && (
                        <p className="mt-1 text-slate-600">{rx.note}</p>
                      )}
                      {rx.file_url ? (
                        <a
                          href={rx.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 font-bold text-teal-700 hover:underline"
                        >
                          <span>View Rx: {rx.file_name || "Attachment"}</span>
                          <ArrowRight className="h-3 w-3" />
                        </a>
                      ) : (
                        rx.file_name && (
                          <p className="mt-1 text-[11px] text-slate-400">
                            File: {rx.file_name}
                          </p>
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Cart Orders */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <ShoppingCart className="h-4 w-4 text-teal-700" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Counter / Ward Orders ({inbox.orders.length})
                </h3>
              </div>

              {inbox.orders.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No counter or ward orders yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {inbox.orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-slate-200 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {ord.customer_phone || "Walk-in / Ward"} •{" "}
                          <span className="font-mono text-teal-800">
                            {formatCurrencyINR(Number(ord.total_ptc || 0))}
                          </span>
                        </span>
                        <select
                          value={ord.status}
                          onChange={(e) =>
                            onUpdateOrderStatus?.(ord.id, e.target.value)
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-800"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Ready">Ready</option>
                          <option value="Completed">Completed</option>
                        </select>
                      </div>
                      <ul className="mt-2 space-y-1 text-slate-600">
                        {(ord.items || []).map((item, idx) => (
                          <li key={idx}>
                            {item.qty}× {item.brandName} (
                            {formatCurrencyINR(Number(item.ptc || 0))})
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
