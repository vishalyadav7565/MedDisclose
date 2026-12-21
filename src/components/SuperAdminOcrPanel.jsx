import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  commitPlatformOcrStock,
  extractPlatformOcrStock,
} from "../services/platformAdminService";

const BLANK_OCR_ROW = {
  brand_name: "",
  manufacturer_name: "",
  generic_drug_name: "",
  batch_number: "",
  expiry_date: "",
  ptr_price: "",
  ptc_price: "",
  mrp_price: "",
  stock_quantity: 10,
  category: "All Medicines",
  in_stock: true,
  needs_review: true,
};

export function SuperAdminOcrPanel({
  pharmacies = [],
  initialPharmacyId = "",
  onStockCommitted,
}) {
  const [selectedPharmacyId, setSelectedPharmacyId] = useState(
    initialPharmacyId ? String(initialPharmacyId) : ""
  );
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [rawOcrText, setRawOcrText] = useState("");
  const [ocrEngine, setOcrEngine] = useState("");
  const [ocrRows, setOcrRows] = useState([]);
  const [stockMode, setStockMode] = useState("set"); // "set" | "add"

  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (initialPharmacyId) {
      setSelectedPharmacyId(String(initialPharmacyId));
    }
  }, [initialPharmacyId]);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setError("");
    setSuccessMsg("");
  };

  const handleScanPhoto = async () => {
    if (!imageFile && !rawOcrText.trim()) {
      setError("Upload a bill/stock sheet photo (or paste text) first.");
      return;
    }
    setScanning(true);
    setError("");
    setSuccessMsg("");
    setScanStatus("Initializing OCR...");
    try {
      const res = await extractPlatformOcrStock({
        file: imageFile,
        ocrText: rawOcrText,
        onProgress: (msg) => setScanStatus(msg),
      });
      setOcrEngine(res?.engine || "");
      if (res?.raw_text) {
        setRawOcrText(res.raw_text);
      }
      const rows = Array.isArray(res?.rows) ? res.rows : [];
      setOcrRows(rows);
      if (rows.length === 0) {
        setError(
          "No structured medicine rows were detected automatically. Edit the Raw OCR Text below (e.g. 'Brand | Mfg | Batch | MM/YY | PTR | PTC | MRP | Qty') and click 'Parse Text to Table', or add rows manually."
        );
      } else {
        setSuccessMsg(
          `Extracted ${rows.length} medicine row(s) via ${
            res?.engine || "OCR"
          }. Review & edit below before updating the store stock table.`
        );
      }
    } catch (err) {
      setError(err?.message || "Failed to extract stock from photo.");
    } finally {
      setScanning(false);
      setScanStatus("");
    }
  };

  const handleReParseRawText = async () => {
    if (!rawOcrText.trim()) {
      setError("Paste or scan OCR text first before parsing.");
      return;
    }
    setScanning(true);
    setError("");
    setSuccessMsg("");
    setScanStatus("Parsing text lines into stock rows...");
    try {
      const res = await extractPlatformOcrStock({
        file: null,
        ocrText: rawOcrText,
      });
      const rows = Array.isArray(res?.rows) ? res.rows : [];
      setOcrEngine(res?.engine || "smart_text_parser");
      setOcrRows(rows);
      if (rows.length === 0) {
        setError(
          "Could not parse rows from text. Format each line like: Augmentin 625 Duo | GSK | Amoxycillin | B123 | 08/29 | 162.40 | 201.71 | 215.00 | 10"
        );
      } else {
        setSuccessMsg(`Parsed ${rows.length} medicine row(s) from text.`);
      }
    } catch (err) {
      setError(err?.message || "Could not parse text.");
    } finally {
      setScanning(false);
      setScanStatus("");
    }
  };

  const handleUpdateRow = (idx, field, value) => {
    setOcrRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleCommitStockTable = async () => {
    setError("");
    setSuccessMsg("");
    if (!selectedPharmacyId) {
      setError("Select the target Pharmacy / Hospital Store first.");
      return;
    }
    const validRows = ocrRows.filter((r) => String(r.brand_name || "").trim());
    if (validRows.length === 0) {
      setError("Add or extract at least one valid medicine row.");
      return;
    }
    setCommitting(true);
    try {
      const res = await commitPlatformOcrStock({
        pharmacy_id: Number(selectedPharmacyId),
        rows: validRows,
        stock_mode: stockMode,
      });
      setSuccessMsg(
        res?.detail ||
          `Updated store stock table (${res?.created_count || 0} created, ${
            res?.updated_count || 0
          } updated).`
      );
      if (onStockCommitted) {
        await onStockCommitted(res);
      }
    } catch (err) {
      setError(err?.message || "Failed to update store stock table.");
    } finally {
      setCommitting(false);
    }
  };

  const selectedStore = pharmacies.find(
    (p) => String(p.id) === String(selectedPharmacyId)
  );

  return (
    <section className="space-y-5">
      {/* Super Admin Exclusive Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-emerald-200 bg-gradient-to-r from-slate-900 via-emerald-950 to-teal-900 p-5 text-white shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/20 text-emerald-300 ring-1 ring-emerald-300/30">
            <Camera className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold sm:text-base">
                OCR Photo Upload → Stock Table Update
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-slate-950">
                <ShieldCheck className="h-3 w-3" />
                <span>Super Admin Only</span>
              </span>
            </div>
            <p className="mt-0.5 text-xs text-emerald-100/85">
              Upload any pharmacy purchase bill, stock sheet photo, or medicine list image. OCR extracts brand, salt, batch, expiry, PTR, PTC, MRP &amp; quantity so you can review and update the store&apos;s stock table directly.
            </p>
          </div>
        </div>
      </div>

      {/* Step 1: Store Selector + Photo Upload */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
          <h3 className="text-sm font-extrabold text-slate-900">
            1. Choose Store &amp; Upload Bill / Stock Photo
          </h3>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700">
                Target Pharmacy / Hospital Store *
              </label>
              <select
                value={selectedPharmacyId}
                onChange={(e) => setSelectedPharmacyId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                <option value="">-- Select Store to Update --</option>
                {pharmacies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.slug}) • {p.medicines_count ?? 0} meds
                  </option>
                ))}
              </select>
            </div>

            {selectedStore && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-semibold text-emerald-950">
                Selected: <strong>{selectedStore.name}</strong> ({selectedStore.district},{" "}
                {selectedStore.state}) • Current Medicines:{" "}
                <strong>{selectedStore.medicines_count ?? 0}</strong>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700">
                Upload Stock / Distributor Bill Photo (JPG, PNG, WEBP)
              </label>
              <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 px-4 py-6 text-center transition hover:bg-emerald-50">
                <Upload className="h-6 w-6 text-emerald-700" />
                <span className="font-extrabold text-slate-800">
                  {imageFile
                    ? imageFile.name
                    : "Click to select photo or capture with camera"}
                </span>
                <span className="text-[11px] text-slate-500">
                  Works best with clear printed wholesale bills, Marg/Busy sheets, or tabular stock photos (max 12 MB)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={scanning || (!imageFile && !rawOcrText.trim())}
                onClick={handleScanPhoto}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
              >
                {scanning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>{scanning ? "Running OCR..." : "Scan Photo via OCR"}</span>
              </button>

              {scanStatus && (
                <span className="text-[11px] font-bold text-emerald-800">
                  {scanStatus}
                </span>
              )}
              {ocrEngine && !scanning && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-700">
                  Engine: {ocrEngine}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Image Preview + Raw OCR Text */}
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-900">
              Photo Preview &amp; Raw OCR Text
            </h3>
            {rawOcrText.trim() && (
              <button
                type="button"
                disabled={scanning}
                onClick={handleReParseRawText}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Parse Text to Table</span>
              </button>
            )}
          </div>

          {previewUrl ? (
            <div className="max-h-52 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
              <img
                src={previewUrl}
                alt="Uploaded OCR bill preview"
                className="mx-auto max-h-52 w-auto object-contain"
              />
            </div>
          ) : (
            <div className="flex h-32 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xs text-slate-400">
              Photo preview appears here
            </div>
          )}

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <FileText className="h-3.5 w-3.5 text-slate-500" />
              <span>Raw OCR Text (editable — you can also paste lines directly)</span>
            </label>
            <textarea
              rows={4}
              value={rawOcrText}
              onChange={(e) => setRawOcrText(e.target.value)}
              placeholder="Extracted text appears here, or paste lines like: Augmentin 625 Duo | GSK | Amoxycillin | B2401 | 08/29 | 162.40 | 201.71 | 215.00 | 15"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-[11px] text-slate-800 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Step 2: Review & Edit Extracted Stock Table */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              2. Extracted Stock Preview Table ({ocrRows.length} row(s))
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Verify brand names, manufacturer, batch, expiry, PTR, PTC, MRP, and stock quantity before updating the store&apos;s stock table.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={stockMode}
              onChange={(e) => setStockMode(e.target.value)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-bold text-slate-800"
            >
              <option value="set">Set Stock Qty (Exact)</option>
              <option value="add">Add Qty to Existing Stock</option>
            </select>

            <button
              type="button"
              onClick={() => setOcrRows((prev) => [...prev, { ...BLANK_OCR_ROW }])}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Row</span>
            </button>

            <button
              type="button"
              disabled={committing || ocrRows.length === 0 || !selectedPharmacyId}
              onClick={handleCommitStockTable}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
            >
              {committing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>Update Store Stock Table</span>
            </button>
          </div>
        </div>

        {ocrRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Upload a bill or stock photo and click <strong>Scan Photo via OCR</strong>, or click <strong>Add Row</strong> to enter stock manually.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold text-slate-700">
                  <th className="px-2.5 py-2.5">#</th>
                  <th className="px-2.5 py-2.5">Brand Name *</th>
                  <th className="px-2.5 py-2.5">Company / Mfg</th>
                  <th className="px-2.5 py-2.5">Generic / Salt</th>
                  <th className="px-2.5 py-2.5">Batch</th>
                  <th className="px-2.5 py-2.5">Expiry Date</th>
                  <th className="px-2.5 py-2.5">PTR (₹) *</th>
                  <th className="px-2.5 py-2.5">PTC (₹) *</th>
                  <th className="px-2.5 py-2.5">MRP (₹)</th>
                  <th className="px-2.5 py-2.5">Qty</th>
                  <th className="px-2.5 py-2.5 text-center">In Stock</th>
                  <th className="px-2.5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ocrRows.map((row, idx) => (
                  <tr
                    key={idx}
                    className={row.needs_review ? "bg-amber-50/40" : "bg-white"}
                  >
                    <td className="px-2.5 py-2 font-mono text-[11px] font-bold text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={row.brand_name || ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "brand_name", e.target.value)
                        }
                        className="w-40 rounded-lg border border-slate-300 px-2 py-1 font-bold"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={row.manufacturer_name || ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "manufacturer_name", e.target.value)
                        }
                        className="w-32 rounded-lg border border-slate-300 px-2 py-1"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={row.generic_drug_name || ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "generic_drug_name", e.target.value)
                        }
                        className="w-36 rounded-lg border border-slate-300 px-2 py-1"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={row.batch_number || ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "batch_number", e.target.value)
                        }
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="date"
                        value={row.expiry_date || ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "expiry_date", e.target.value)
                        }
                        className="w-32 rounded-lg border border-slate-300 px-2 py-1"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.ptr_price ?? ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "ptr_price", e.target.value)
                        }
                        className="w-20 rounded-lg border border-slate-300 px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.ptc_price ?? ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "ptc_price", e.target.value)
                        }
                        className="w-20 rounded-lg border border-slate-300 px-2 py-1 font-mono font-bold"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.mrp_price ?? ""}
                        onChange={(e) =>
                          handleUpdateRow(idx, "mrp_price", e.target.value)
                        }
                        className="w-20 rounded-lg border border-slate-300 px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min="0"
                        value={row.stock_quantity ?? 0}
                        onChange={(e) =>
                          handleUpdateRow(idx, "stock_quantity", e.target.value)
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={row.in_stock !== false}
                        onChange={(e) =>
                          handleUpdateRow(idx, "in_stock", e.target.checked)
                        }
                        className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                      />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setOcrRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                        title="Remove row"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
