import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeIndianRupee,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  Loader2,
  PackageCheck,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  Users,
  X,
} from "lucide-react";
import {
  createErpParty,
  createErpPurchase,
  createErpSaleBill,
  deleteErpParty,
  fetchErpParties,
  fetchErpPurchases,
  fetchErpSaleBills,
  fetchErpSummary,
  recordErpPartyPayment,
} from "../services/erpService";
import { formatCurrencyINR, formatExpiryDate, formatTimestampIST } from "../data/sampleData";

const EMPTY_PURCHASE_ROW = {
  medicine_id: null,
  brand_name: "",
  manufacturer_name: "",
  generic_drug_name: "",
  batch_number: "",
  expiry_date: "",
  qty: "10",
  free_qty: "0",
  purchase_rate: "",
  ptr_price: "",
  ptc_price: "",
  mrp_price: "",
  gst_percent: "12",
};

function computeExpiryDays(expiryDateStr) {
  if (!expiryDateStr) return null;
  const dt = new Date(expiryDateStr);
  if (Number.isNaN(dt.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  dt.setHours(0, 0, 0, 0);
  return Math.round((dt.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function PharmacyManagementHub({
  store,
  medicines = [],
  onRefreshStore,
  initialSection = "billing",
}) {
  const [section, setSection] = useState(initialSection);
  const [summary, setSummary] = useState(null);
  const [parties, setParties] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [bills, setBills] = useState([]);
  const [loadingErp, setLoadingErp] = useState(true);
  const [erpError, setErpError] = useState("");
  const [erpSuccess, setErpSuccess] = useState("");

  // --- POS BILLING STATE ---
  const [medSearch, setMedSearch] = useState("");
  const [billItems, setBillItems] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("Walk-in Patient");
  const [customerPhone, setCustomerPhone] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [paymentMode, setPaymentMode] = useState("CASH");
  const [discountPercent, setDiscountPercent] = useState("0");
  const [billAmountPaid, setBillAmountPaid] = useState("");
  const [savingBill, setSavingBill] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState(null);

  // --- PURCHASE ENTRY STATE ---
  const [supplierId, setSupplierId] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [purchasePaid, setPurchasePaid] = useState("0");
  const [purchaseNotes, setPurchaseNotes] = useState("");
  const [purchaseRows, setPurchaseRows] = useState([{ ...EMPTY_PURCHASE_ROW }]);
  const [savingPurchase, setSavingPurchase] = useState(false);

  // --- EXPIRY & STOCK ALERTS ---
  const [alertFilter, setAlertFilter] = useState("expiring"); // "expired" | "expiring" | "low"

  // --- PARTY LEDGER STATE ---
  const [partyFilter, setPartyFilter] = useState("ALL");
  const [partyForm, setPartyForm] = useState({
    party_type: "SUPPLIER",
    name: "",
    phone: "",
    gstin: "",
    dl_number: "",
    opening_balance: "0",
    address: "",
  });
  const [savingParty, setSavingParty] = useState(false);
  const [paymentDraft, setPaymentDraft] = useState({});

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  const loadErpData = useCallback(async () => {
    setLoadingErp(true);
    setErpError("");
    try {
      const [sumData, partyList, purchaseList, billList] = await Promise.all([
        fetchErpSummary(),
        fetchErpParties(),
        fetchErpPurchases(),
        fetchErpSaleBills(),
      ]);
      setSummary(sumData);
      setParties(partyList);
      setPurchases(purchaseList);
      setBills(billList);
    } catch (err) {
      setErpError(err?.message || "Could not load Medical Management data.");
    } finally {
      setLoadingErp(false);
    }
  }, []);

  useEffect(() => {
    loadErpData();
  }, [loadErpData]);

  const suppliers = useMemo(
    () => parties.filter((p) => p.party_type === "SUPPLIER"),
    [parties]
  );
  const customers = useMemo(
    () => parties.filter((p) => p.party_type === "CUSTOMER"),
    [parties]
  );

  // --- POS BILLING HELPERS ---
  const matchingCatalog = useMemo(() => {
    const q = medSearch.trim().toLowerCase();
    const list = q
      ? medicines.filter(
          (m) =>
            m.brandName.toLowerCase().includes(q) ||
            (m.genericName || "").toLowerCase().includes(q) ||
            (m.batchNumber || "").toLowerCase().includes(q)
        )
      : medicines;
    return list.slice(0, 12);
  }, [medicines, medSearch]);

  const addMedicineToBill = (med) => {
    setErpError("");
    setBillItems((prev) => {
      const existing = prev.find((i) => i.medicine_id === med.id);
      if (existing) {
        return prev.map((i) =>
          i.medicine_id === med.id ? { ...i, qty: Number(i.qty || 1) + 1 } : i
        );
      }
      return [
        ...prev,
        {
          medicine_id: med.id,
          brand_name: med.brandName,
          batch_number: med.batchNumber || "",
          expiry_date: med.expiryDate || "",
          qty: 1,
          unit_price: Number(med.ptc || med.mrp || 0).toFixed(2),
          mrp_price: med.mrp != null ? Number(med.mrp).toFixed(2) : "",
          gst_percent: "12",
        },
      ];
    });
  };

  const billTotals = useMemo(() => {
    const subtotal = billItems.reduce(
      (sum, item) => sum + Number(item.qty || 0) * Number(item.unit_price || 0),
      0
    );
    const discPct = Math.min(100, Math.max(0, Number(discountPercent || 0)));
    const discAmt = (subtotal * discPct) / 100;
    const netTotal = Math.max(0, subtotal - discAmt);
    const gstEmbedded = billItems.reduce((sum, item) => {
      const line = Number(item.qty || 0) * Number(item.unit_price || 0);
      const gstPct = Number(item.gst_percent || 0);
      if (gstPct <= 0) return sum;
      return sum + (line - line / (1 + gstPct / 100));
    }, 0);
    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountAmount: Number(discAmt.toFixed(2)),
      gstAmount: Number(gstEmbedded.toFixed(2)),
      netTotal: Number(netTotal.toFixed(2)),
    };
  }, [billItems, discountPercent]);

  const handleCreateBill = async (e) => {
    e.preventDefault();
    setErpError("");
    setErpSuccess("");
    if (billItems.length === 0) {
      setErpError("Add at least one medicine to generate a bill.");
      return;
    }
    setSavingBill(true);
    try {
      const paidNum =
        billAmountPaid !== ""
          ? Number(billAmountPaid)
          : paymentMode === "CREDIT"
          ? 0
          : billTotals.netTotal;

      const created = await createErpSaleBill({
        customer_id: customerId ? Number(customerId) : null,
        customer_name: customerName.trim() || "Walk-in Patient",
        customer_phone: customerPhone.trim(),
        doctor_name: doctorName.trim(),
        payment_mode: paymentMode,
        discount_percent: Number(discountPercent || 0),
        amount_paid: paidNum,
        items: billItems.map((item) => ({
          medicine_id: item.medicine_id || null,
          brand_name: item.brand_name,
          batch_number: item.batch_number || "",
          expiry_date: item.expiry_date || null,
          qty: Math.max(1, Number(item.qty || 1)),
          unit_price: Number(item.unit_price || 0).toFixed(2),
          mrp_price: item.mrp_price ? Number(item.mrp_price).toFixed(2) : null,
          gst_percent: Number(item.gst_percent || 0),
        })),
      });

      setBillItems([]);
      setCustomerId("");
      setCustomerName("Walk-in Patient");
      setCustomerPhone("");
      setDoctorName("");
      setDiscountPercent("0");
      setBillAmountPaid("");
      setActiveInvoice(created);
      setErpSuccess(
        `Bill ${created.bill_number} saved (${formatCurrencyINR(created.net_total)}). Stock updated automatically.`
      );
      await loadErpData();
      if (onRefreshStore) await onRefreshStore();
    } catch (err) {
      setErpError(err?.message || "Failed to generate bill.");
    } finally {
      setSavingBill(false);
    }
  };

  // --- PURCHASE ENTRY HELPERS ---
  const purchaseTotal = useMemo(
    () =>
      purchaseRows.reduce((sum, r) => {
        const base = Number(r.qty || 0) * Number(r.purchase_rate || 0);
        return sum + base * (1 + Number(r.gst_percent || 0) / 100);
      }, 0),
    [purchaseRows]
  );

  const handleSavePurchase = async (e) => {
    e.preventDefault();
    setErpError("");
    setErpSuccess("");
    const validRows = purchaseRows.filter((r) => r.brand_name.trim());
    if (!invoiceNo.trim() || validRows.length === 0) {
      setErpError("Enter Purchase Invoice No. and at least one medicine row.");
      return;
    }
    setSavingPurchase(true);
    try {
      const created = await createErpPurchase({
        supplier_id: supplierId ? Number(supplierId) : null,
        supplier_name:
          supplierName.trim() ||
          suppliers.find((s) => String(s.id) === String(supplierId))?.name ||
          "Wholesale Supplier",
        invoice_no: invoiceNo.trim(),
        invoice_date: invoiceDate,
        amount_paid: Number(purchasePaid || 0),
        notes: purchaseNotes.trim(),
        items: validRows.map((r) => ({
          medicine_id: r.medicine_id || null,
          brand_name: r.brand_name.trim(),
          manufacturer_name: r.manufacturer_name.trim() || "Standard Pharma",
          generic_drug_name: r.generic_drug_name.trim() || r.brand_name.trim(),
          batch_number: r.batch_number.trim(),
          expiry_date: r.expiry_date || null,
          qty: Math.max(1, Number(r.qty || 1)),
          free_qty: Math.max(0, Number(r.free_qty || 0)),
          purchase_rate: Number(r.purchase_rate || 0).toFixed(2),
          ptr_price: Number(r.ptr_price || r.purchase_rate || 1).toFixed(2),
          ptc_price: Number(r.ptc_price || r.ptr_price || r.purchase_rate || 1).toFixed(2),
          mrp_price: r.mrp_price ? Number(r.mrp_price).toFixed(2) : null,
          gst_percent: Number(r.gst_percent || 0),
        })),
      });

      setInvoiceNo("");
      setPurchasePaid("0");
      setPurchaseNotes("");
      setPurchaseRows([{ ...EMPTY_PURCHASE_ROW }]);
      setErpSuccess(
        `Purchase ${created.invoice_no} recorded (${formatCurrencyINR(created.total_amount)}). Medicine stock & PTR/PTC synced to your Counter QR!`
      );
      await loadErpData();
      if (onRefreshStore) await onRefreshStore();
    } catch (err) {
      setErpError(err?.message || "Failed to save purchase invoice.");
    } finally {
      setSavingPurchase(false);
    }
  };

  // --- PARTY LEDGER HELPERS ---
  const handleCreateParty = async (e) => {
    e.preventDefault();
    setErpError("");
    setErpSuccess("");
    if (!partyForm.name.trim()) {
      setErpError("Enter supplier or customer name.");
      return;
    }
    setSavingParty(true);
    try {
      const created = await createErpParty({
        ...partyForm,
        opening_balance: Number(partyForm.opening_balance || 0),
      });
      setPartyForm({
        party_type: partyForm.party_type,
        name: "",
        phone: "",
        gstin: "",
        dl_number: "",
        opening_balance: "0",
        address: "",
      });
      setErpSuccess(`${created.name} added to Party Ledger.`);
      await loadErpData();
    } catch (err) {
      setErpError(err?.message || "Could not add party.");
    } finally {
      setSavingParty(false);
    }
  };

  const handleRecordPayment = async (partyId) => {
    const amt = Number(paymentDraft[partyId] || 0);
    if (amt <= 0) return;
    setErpError("");
    try {
      const updated = await recordErpPartyPayment(partyId, amt);
      setPaymentDraft((prev) => ({ ...prev, [partyId]: "" }));
      setErpSuccess(
        `Recorded payment of ${formatCurrencyINR(amt)} for ${updated.name}.`
      );
      await loadErpData();
    } catch (err) {
      setErpError(err?.message || "Could not record payment.");
    }
  };

  // --- LOCAL EXPIRY / LOW STOCK COMPUTATION (works in demo & live) ---
  const localAlerts = useMemo(() => {
    const expired = [];
    const expiringSoon = [];
    const lowStock = [];
    medicines.forEach((m) => {
      const days = computeExpiryDays(m.expiryDate);
      if (days !== null && days < 0) {
        expired.push({ ...m, daysLeft: days });
      } else if (days !== null && days <= 90) {
        expiringSoon.push({ ...m, daysLeft: days });
      }
      if (
        m.stockStatus !== "Available" ||
        (m.stockQuantity > 0 && m.stockQuantity <= 5)
      ) {
        lowStock.push(m);
      }
    });
    return { expired, expiringSoon, lowStock };
  }, [medicines]);

  const activeAlertList =
    alertFilter === "expired"
      ? localAlerts.expired
      : alertFilter === "low"
      ? localAlerts.lowStock
      : localAlerts.expiringSoon;

  const filteredParties = useMemo(
    () =>
      partyFilter === "ALL"
        ? parties
        : parties.filter((p) => p.party_type === partyFilter),
    [parties, partyFilter]
  );

  return (
    <div className="space-y-5">
      {/* Top Medical Management Software KPI Bar */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Today&apos;s POS Sales</span>
            <Receipt className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-extrabold text-emerald-950">
            {formatCurrencyINR(summary?.today_sales ?? 0)}
          </div>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
            {summary?.today_bills_count ?? 0} bill(s) today • 30d:{" "}
            {formatCurrencyINR(summary?.month_sales ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>30-Day Purchases</span>
            <Truck className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-extrabold text-slate-900">
            {formatCurrencyINR(summary?.month_purchases ?? 0)}
          </div>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
            {purchases.length} purchase invoice(s) logged
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
            <span>Expiry &amp; Stock Alerts</span>
            <AlertTriangle className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-xl font-extrabold text-rose-700">
              {localAlerts.expired.length}
            </span>
            <span className="text-[11px] font-bold text-rose-700">expired</span>
            <span className="font-mono text-lg font-extrabold text-amber-700">
              • {localAlerts.expiringSoon.length}
            </span>
            <span className="text-[11px] font-bold text-amber-800">soon</span>
          </div>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-600">
            {localAlerts.lowStock.length} low / out-of-stock
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Party Ledger Balances</span>
            <BadgeIndianRupee className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-1.5 text-xs font-extrabold text-slate-900">
            <div>
              Payable:{" "}
              <span className="font-mono text-rose-700">
                {formatCurrencyINR(summary?.supplier_payable ?? 0)}
              </span>
            </div>
            <div>
              Receivable:{" "}
              <span className="font-mono text-emerald-700">
                {formatCurrencyINR(summary?.customer_receivable ?? 0)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Module Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "billing", label: "POS Billing & GST Invoice", Icon: Receipt },
            { id: "purchases", label: "Purchase & Stock In", Icon: Truck },
            {
              id: "expiry",
              label: `Expiry & Stock Alerts (${
                localAlerts.expired.length + localAlerts.expiringSoon.length
              })`,
              Icon: CalendarClock,
            },
            {
              id: "parties",
              label: `Suppliers & Customers (${parties.length})`,
              Icon: Users,
            },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                section === id
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={loadErpData}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingErp ? "animate-spin" : ""}`} />
          <span>Sync</span>
        </button>
      </div>

      {erpError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800">
          {erpError}
        </div>
      )}
      {erpSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{erpSuccess}</span>
        </div>
      )}

      {/* SECTION 1: POS BILLING & GST INVOICE */}
      {section === "billing" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Medicine Picker */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
            <h3 className="text-sm font-extrabold text-slate-900">
              1. Pick Medicines for Retail / Counter Bill
            </h3>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={medSearch}
                onChange={(e) => setMedSearch(e.target.value)}
                placeholder="Search brand, salt, or batch..."
                className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {matchingCatalog.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No matching medicines in stock. Add via Purchase or Stock Upload.
                </p>
              ) : (
                matchingCatalog.map((med) => (
                  <div
                    key={med.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-slate-900">
                        {med.brandName}
                      </p>
                      <p className="truncate text-[11px] text-teal-800">
                        {med.genericName}
                        {med.batchNumber ? ` • Batch ${med.batchNumber}` : ""}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                        PTC {formatCurrencyINR(med.ptc)}
                        {med.mrp != null ? ` • MRP ${formatCurrencyINR(med.mrp)}` : ""}
                        {med.stockQuantity > 0 ? ` • Qty: ${med.stockQuantity}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addMedicineToBill(med)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: Active Bill Cart & Customer Checkout */}
          <form
            onSubmit={handleCreateBill}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-7 sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                2. Invoice Cart &amp; Payment
              </h3>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-900">
                {billItems.length} item(s)
              </span>
            </div>

            {billItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 py-10 text-center text-xs text-slate-500">
                Select medicines on the left to add them to this customer bill.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-[11px] font-bold text-slate-600">
                      <th className="px-2.5 py-2">Medicine</th>
                      <th className="px-2 py-2">Qty</th>
                      <th className="px-2 py-2">Rate (₹)</th>
                      <th className="px-2 py-2">GST %</th>
                      <th className="px-2.5 py-2 text-right">Amount</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {billItems.map((item, idx) => {
                      const line = Number(item.qty || 0) * Number(item.unit_price || 0);
                      return (
                        <tr key={`${item.medicine_id}-${idx}`}>
                          <td className="px-2.5 py-2">
                            <p className="font-bold text-slate-900">{item.brand_name}</p>
                            {item.batch_number && (
                              <p className="font-mono text-[10px] text-slate-500">
                                Batch: {item.batch_number}
                              </p>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min="1"
                              value={item.qty}
                              onChange={(e) =>
                                setBillItems((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx ? { ...row, qty: e.target.value } : row
                                  )
                                )
                              }
                              className="w-14 rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.unit_price}
                              onChange={(e) =>
                                setBillItems((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx
                                      ? { ...row, unit_price: e.target.value }
                                      : row
                                  )
                                )
                              }
                              className="w-20 rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={item.gst_percent}
                              onChange={(e) =>
                                setBillItems((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx
                                      ? { ...row, gst_percent: e.target.value }
                                      : row
                                  )
                                )
                              }
                              className="rounded-lg border border-slate-300 px-1.5 py-1 text-xs"
                            >
                              <option value="0">0%</option>
                              <option value="5">5%</option>
                              <option value="12">12%</option>
                              <option value="18">18%</option>
                            </select>
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono font-extrabold text-slate-900">
                            {formatCurrencyINR(line)}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setBillItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              {customers.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700">
                    Saved Credit Customer (Optional)
                  </label>
                  <select
                    value={customerId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerId(val);
                      const found = customers.find((c) => String(c.id) === val);
                      if (found) {
                        setCustomerName(found.name);
                        setCustomerPhone(found.phone || "");
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
                  >
                    <option value="">Walk-in Patient / New Customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700">
                  Patient / Customer Name
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Doctor Name (Optional)
                </label>
                <input
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  placeholder="Dr. ..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Payment Mode
                </label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-900"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI / QR</option>
                  <option value="CARD">Card</option>
                  <option value="CREDIT">Credit (Udhar)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Discount %
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700">
                  Amount Received (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={billAmountPaid}
                  onChange={(e) => setBillAmountPaid(e.target.value)}
                  placeholder={
                    paymentMode === "CREDIT" ? "0.00" : String(billTotals.netTotal)
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs">
              <div className="space-y-0.5">
                <p className="text-slate-600">
                  Subtotal: <strong className="font-mono">{formatCurrencyINR(billTotals.subtotal)}</strong> • Disc:{" "}
                  <strong className="font-mono">-{formatCurrencyINR(billTotals.discountAmount)}</strong> • Incl. GST:{" "}
                  <strong className="font-mono">{formatCurrencyINR(billTotals.gstAmount)}</strong>
                </p>
                <p className="text-base font-extrabold text-emerald-950">
                  Net Payable:{" "}
                  <span className="font-mono">{formatCurrencyINR(billTotals.netTotal)}</span>
                </p>
              </div>

              <button
                type="submit"
                disabled={savingBill || billItems.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingBill ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CreditCard className="h-4 w-4" />
                )}
                <span>Generate Bill &amp; Print</span>
              </button>
            </div>
          </form>

          {/* Recent Bills List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-12 sm:p-5">
            <h3 className="text-sm font-extrabold text-slate-900">
              Recent Sales Bills ({bills.length})
            </h3>
            {bills.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No sales bills generated yet.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                      <th className="px-3 py-2">Bill No.</th>
                      <th className="px-3 py-2">Customer</th>
                      <th className="px-3 py-2">Mode</th>
                      <th className="px-3 py-2 text-right">Net Total</th>
                      <th className="px-3 py-2 text-right">Balance Due</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bills.map((bill) => (
                      <tr key={bill.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono font-extrabold text-emerald-900">
                          {bill.bill_number}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-bold text-slate-900">{bill.customer_name}</span>
                          {bill.customer_phone && (
                            <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                              {bill.customer_phone}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-700">
                          {bill.payment_mode}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-extrabold text-slate-900">
                          {formatCurrencyINR(bill.net_total)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-700">
                          {Number(bill.balance_due) > 0
                            ? formatCurrencyINR(bill.balance_due)
                            : "Paid"}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setActiveInvoice(bill)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Print</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: PURCHASE ENTRY (AUTO-SYNC TO STOCK & QR) */}
      {section === "purchases" && (
        <div className="space-y-5">
          <form
            onSubmit={handleSavePurchase}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  New Wholesale Purchase Entry (Auto-Updates Stock &amp; QR Prices)
                </h3>
                <p className="text-xs text-slate-500">
                  Adding a purchase automatically adds stock quantities, updates Batch/Expiry/PTR/PTC, and refreshes your UPFSDA timestamp.
                </p>
              </div>
              <span className="rounded-full bg-teal-100 px-3 py-1 font-mono text-xs font-extrabold text-teal-900">
                Total: {formatCurrencyINR(purchaseTotal)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
              <div>
                <label className="block font-bold text-slate-700">
                  Select Supplier (Optional)
                </label>
                <select
                  value={supplierId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSupplierId(val);
                    const sup = suppliers.find((s) => String(s.id) === val);
                    if (sup) setSupplierName(sup.name);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
                >
                  <option value="">-- Custom / Cash Distributor --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700">
                  Supplier Name
                </label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="e.g. Sharma Pharma Distributors"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700">
                  Invoice No. *
                </label>
                <input
                  type="text"
                  required
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="PO-2026-101"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700">
                  Invoice Date
                </label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {purchaseRows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs sm:grid-cols-6"
                >
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-slate-600">
                      Brand Name *
                    </label>
                    <input
                      type="text"
                      required
                      list="reconmart-med-names"
                      value={row.brand_name}
                      onChange={(e) => {
                        const val = e.target.value;
                        const matched = medicines.find(
                          (m) => m.brandName.toLowerCase() === val.toLowerCase()
                        );
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? matched
                                ? {
                                    ...item,
                                    medicine_id: matched.id,
                                    brand_name: matched.brandName,
                                    manufacturer_name: matched.manufacturerName,
                                    generic_drug_name: matched.genericName,
                                    ptr_price: String(matched.ptr),
                                    ptc_price: String(matched.ptc),
                                    mrp_price: matched.mrp != null ? String(matched.mrp) : "",
                                  }
                                : { ...item, medicine_id: null, brand_name: val }
                              : item
                          )
                        );
                      }}
                      placeholder="Augmentin 625 Duo"
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      Company / Mfg
                    </label>
                    <input
                      type="text"
                      value={row.manufacturer_name}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, manufacturer_name: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Cipla / GSK"
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      Batch No.
                    </label>
                    <input
                      type="text"
                      value={row.batch_number}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, batch_number: e.target.value } : item
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      Expiry Date
                    </label>
                    <input
                      type="date"
                      value={row.expiry_date}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, expiry_date: e.target.value } : item
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      Qty + Free
                    </label>
                    <div className="mt-0.5 flex gap-1">
                      <input
                        type="number"
                        min="1"
                        value={row.qty}
                        onChange={(e) =>
                          setPurchaseRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, qty: e.target.value } : item
                            )
                          )
                        }
                        className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono"
                      />
                      <input
                        type="number"
                        min="0"
                        value={row.free_qty}
                        onChange={(e) =>
                          setPurchaseRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, free_qty: e.target.value } : item
                            )
                          )
                        }
                        title="Free Qty"
                        className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      Purchase Rate (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={row.purchase_rate}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, purchase_rate: e.target.value } : item
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      PTR (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={row.ptr_price}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, ptr_price: e.target.value } : item
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      PTC (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={row.ptc_price}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, ptc_price: e.target.value } : item
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      MRP (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={row.mrp_price}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, mrp_price: e.target.value } : item
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">
                      GST %
                    </label>
                    <select
                      value={row.gst_percent}
                      onChange={(e) =>
                        setPurchaseRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, gst_percent: e.target.value } : item
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="0">0%</option>
                      <option value="5">5%</option>
                      <option value="12">12%</option>
                      <option value="18">18%</option>
                    </select>
                  </div>
                  <div className="flex items-end justify-end">
                    {purchaseRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPurchaseRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <datalist id="reconmart-med-names">
                {medicines.map((m) => (
                  <option key={m.id} value={m.brandName} />
                ))}
              </datalist>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  setPurchaseRows((prev) => [...prev, { ...EMPTY_PURCHASE_ROW }])
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Add Another Item</span>
              </button>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 font-bold text-slate-700">
                  <span>Paid Now (₹):</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={purchasePaid}
                    onChange={(e) => setPurchasePaid(e.target.value)}
                    className="w-28 rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </label>

                <button
                  type="submit"
                  disabled={savingPurchase}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60"
                >
                  {savingPurchase ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <PackageCheck className="h-4 w-4" />
                  )}
                  <span>Save Purchase &amp; Update Stock</span>
                </button>
              </div>
            </div>
          </form>

          {/* Recent Purchases */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h3 className="text-sm font-extrabold text-slate-900">
              Recent Purchase Invoices ({purchases.length})
            </h3>
            {purchases.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No purchase invoices recorded yet.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                      <th className="px-3 py-2">Invoice No.</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Supplier</th>
                      <th className="px-3 py-2">Items</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {purchases.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2 font-mono font-extrabold text-slate-900">
                          {p.invoice_no}
                        </td>
                        <td className="px-3 py-2">{p.invoice_date}</td>
                        <td className="px-3 py-2 font-bold text-slate-800">
                          {p.supplier_name}
                        </td>
                        <td className="px-3 py-2">{(p.items || []).length} item(s)</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          {formatCurrencyINR(p.total_amount)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-rose-700">
                          {Number(p.balance_due) > 0
                            ? formatCurrencyINR(p.balance_due)
                            : "Settled"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: EXPIRY & LOW STOCK ALERTS */}
      {section === "expiry" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Batch Expiry &amp; Low Stock Monitor
              </h3>
              <p className="text-xs text-slate-500">
                Identify near-expiry stock within 90 days, already expired batches, or out-of-stock medicines.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              {[
                {
                  id: "expiring",
                  label: `Expiring in 90d (${localAlerts.expiringSoon.length})`,
                },
                { id: "expired", label: `Expired (${localAlerts.expired.length})` },
                { id: "low", label: `Low / Out (${localAlerts.lowStock.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAlertFilter(tab.id)}
                  className={`rounded-xl px-3 py-1.5 ${
                    alertFilter === tab.id
                      ? "bg-amber-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeAlertList.length === 0 ? (
            <p className="py-10 text-center text-xs font-semibold text-slate-500">
              No items in this alert category.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                    <th className="px-3 py-2">Brand / Salt</th>
                    <th className="px-3 py-2">Batch</th>
                    <th className="px-3 py-2">Expiry Date</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">PTC</th>
                    <th className="px-3 py-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeAlertList.map((med) => (
                    <tr key={med.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-extrabold text-slate-900">{med.brandName}</p>
                        <p className="text-[11px] text-slate-500">{med.genericName}</p>
                      </td>
                      <td className="px-3 py-2.5 font-mono">{med.batchNumber || "—"}</td>
                      <td className="px-3 py-2.5 font-bold">
                        {formatExpiryDate(med.expiryDate)}
                        {typeof med.daysLeft === "number" && (
                          <span
                            className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              med.daysLeft < 0
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {med.daysLeft < 0
                              ? `${Math.abs(med.daysLeft)}d ago`
                              : `${med.daysLeft}d left`}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">
                        {med.stockQuantity ?? 0}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">
                        {formatCurrencyINR(med.ptc)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            med.stockStatus === "Available"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {med.stockStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: SUPPLIERS & CUSTOMERS PARTY LEDGER */}
      {section === "parties" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleCreateParty}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs lg:col-span-4"
          >
            <h3 className="text-sm font-extrabold text-slate-900">
              Add Supplier or Credit Customer
            </h3>
            <div>
              <label className="block font-bold text-slate-700">Party Type</label>
              <select
                value={partyForm.party_type}
                onChange={(e) =>
                  setPartyForm({ ...partyForm, party_type: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
              >
                <option value="SUPPLIER">Wholesale Supplier / Distributor</option>
                <option value="CUSTOMER">Credit Customer / Patient</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700">Name *</label>
              <input
                type="text"
                required
                value={partyForm.name}
                onChange={(e) => setPartyForm({ ...partyForm, name: e.target.value })}
                placeholder="e.g. MedPlus Agency / Ramesh Kumar"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700">Phone</label>
                <input
                  type="tel"
                  value={partyForm.phone}
                  onChange={(e) => setPartyForm({ ...partyForm, phone: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700">Opening Due (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={partyForm.opening_balance}
                  onChange={(e) =>
                    setPartyForm({ ...partyForm, opening_balance: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700">GSTIN</label>
                <input
                  type="text"
                  value={partyForm.gstin}
                  onChange={(e) => setPartyForm({ ...partyForm, gstin: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700">Drug Lic No.</label>
                <input
                  type="text"
                  value={partyForm.dl_number}
                  onChange={(e) =>
                    setPartyForm({ ...partyForm, dl_number: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingParty}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {savingParty ? "Saving..." : "Save Party"}
            </button>
          </form>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                Party Ledger ({filteredParties.length})
              </h3>
              <div className="flex gap-1 text-xs font-bold">
                {[
                  { id: "ALL", label: "All" },
                  { id: "SUPPLIER", label: "Suppliers" },
                  { id: "CUSTOMER", label: "Customers" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPartyFilter(f.id)}
                    className={`rounded-xl px-3 py-1 ${
                      partyFilter === f.id
                        ? "bg-emerald-700 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredParties.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No parties added yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {filteredParties.map((party) => (
                  <div
                    key={party.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            party.party_type === "SUPPLIER"
                              ? "bg-teal-100 text-teal-900"
                              : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {party.party_type}
                        </span>
                        <span className="font-extrabold text-slate-900">
                          {party.name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        {party.phone || "No phone"}
                        {party.gstin ? ` • GSTIN: ${party.gstin}` : ""}
                        {party.dl_number ? ` • DL: ${party.dl_number}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-mono text-xs font-extrabold ${
                          Number(party.balance_due) > 0
                            ? party.party_type === "SUPPLIER"
                              ? "text-rose-700"
                              : "text-emerald-700"
                            : "text-slate-500"
                        }`}
                      >
                        Due: {formatCurrencyINR(party.balance_due)}
                      </span>
                      {Number(party.balance_due) > 0 && (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.01"
                            min="1"
                            placeholder="Pay ₹"
                            value={paymentDraft[party.id] || ""}
                            onChange={(e) =>
                              setPaymentDraft((prev) => ({
                                ...prev,
                                [party.id]: e.target.value,
                              }))
                            }
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleRecordPayment(party.id)}
                            className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                          >
                            Settle
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteErpParty(party.id);
                          await loadErpData();
                        }}
                        className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                        title="Delete party"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRINTABLE GST RETAIL / HOSPITAL INVOICE MODAL */}
      {activeInvoice && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 print:hidden">
              <h3 className="text-sm font-extrabold text-slate-900">
                Tax / Retail Invoice — {activeInvoice.bill_number}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-800"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveInvoice(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-4 text-xs text-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h4 className="text-base font-extrabold text-slate-950">
                    {store.pharmacyName}
                  </h4>
                  {store.hospitalName && (
                    <p className="inline-flex items-center gap-1 font-bold text-teal-800">
                      <Building2 className="h-3.5 w-3.5" />
                      <span>{store.hospitalName}</span>
                    </p>
                  )}
                  <p className="mt-0.5 text-slate-600">{store.premisesAddress}</p>
                  <p className="mt-0.5 font-mono text-[11px] font-bold">
                    DL: {store.drugLicenseNumber} • Ph: {store.phone}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-extrabold text-emerald-900">
                    {activeInvoice.bill_number}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatTimestampIST(new Date(activeInvoice.bill_date || Date.now()))}
                  </p>
                  <p className="mt-1 font-bold">
                    Mode: {activeInvoice.payment_mode}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 p-3">
                <div>
                  <span className="font-bold text-slate-500">Patient:</span>{" "}
                  <strong>{activeInvoice.customer_name}</strong>
                  {activeInvoice.customer_phone && ` (${activeInvoice.customer_phone})`}
                </div>
                {activeInvoice.doctor_name && (
                  <div>
                    <span className="font-bold text-slate-500">Prescribed By:</span>{" "}
                    <strong>{activeInvoice.doctor_name}</strong>
                  </div>
                )}
              </div>

              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-50 text-[11px] font-bold">
                    <th className="px-2 py-2">#</th>
                    <th className="px-2 py-2">Medicine</th>
                    <th className="px-2 py-2">Batch / Exp</th>
                    <th className="px-2 py-2 text-right">Qty</th>
                    <th className="px-2 py-2 text-right">Rate</th>
                    <th className="px-2 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(activeInvoice.items || []).map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-2 py-2 font-mono">{idx + 1}</td>
                      <td className="px-2 py-2 font-bold">{item.brand_name}</td>
                      <td className="px-2 py-2 font-mono text-[11px]">
                        {item.batch_number || "—"}
                        {item.expiry_date ? ` (${formatExpiryDate(item.expiry_date)})` : ""}
                      </td>
                      <td className="px-2 py-2 text-right font-mono">{item.qty}</td>
                      <td className="px-2 py-2 text-right font-mono">
                        {formatCurrencyINR(item.unit_price)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-bold">
                        {formatCurrencyINR(item.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col items-end gap-1 border-t border-slate-200 pt-3 text-xs">
                <p>
                  Subtotal:{" "}
                  <strong className="font-mono">
                    {formatCurrencyINR(activeInvoice.subtotal)}
                  </strong>
                </p>
                {Number(activeInvoice.discount_amount) > 0 && (
                  <p>
                    Discount ({activeInvoice.discount_percent}%):{" "}
                    <strong className="font-mono">
                      -{formatCurrencyINR(activeInvoice.discount_amount)}
                    </strong>
                  </p>
                )}
                <p>
                  Included GST:{" "}
                  <strong className="font-mono">
                    {formatCurrencyINR(activeInvoice.gst_amount)}
                  </strong>
                </p>
                <p className="text-base font-extrabold text-emerald-950">
                  Net Total:{" "}
                  <span className="font-mono">
                    {formatCurrencyINR(activeInvoice.net_total)}
                  </span>
                </p>
                {Number(activeInvoice.balance_due) > 0 && (
                  <p className="font-bold text-rose-700">
                    Balance Due: {formatCurrencyINR(activeInvoice.balance_due)}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
