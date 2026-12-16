import { djangoFetch, isDjangoApiConfigured } from "../lib/djangoApi";

const DEMO_ERP_KEY = "reconmart_demo_erp_v1";

function loadDemoErp() {
  try {
    const raw = localStorage.getItem(DEMO_ERP_KEY);
    return raw
      ? JSON.parse(raw)
      : { parties: [], purchases: [], bills: [] };
  } catch {
    return { parties: [], purchases: [], bills: [] };
  }
}

function saveDemoErp(data) {
  try {
    localStorage.setItem(DEMO_ERP_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchErpSummary() {
  if (!isDjangoApiConfigured) {
    const demo = loadDemoErp();
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayBills = demo.bills.filter((b) =>
      String(b.bill_date || "").startsWith(todayStr)
    );
    return {
      today_sales: todayBills.reduce((s, b) => s + Number(b.net_total || 0), 0),
      today_bills_count: todayBills.length,
      month_sales: demo.bills.reduce((s, b) => s + Number(b.net_total || 0), 0),
      month_purchases: demo.purchases.reduce(
        (s, p) => s + Number(p.total_amount || 0),
        0
      ),
      supplier_payable: demo.parties
        .filter((p) => p.party_type === "SUPPLIER")
        .reduce((s, p) => s + Number(p.balance_due || 0), 0),
      customer_receivable: demo.parties
        .filter((p) => p.party_type === "CUSTOMER")
        .reduce((s, p) => s + Number(p.balance_due || 0), 0),
      expired_count: 0,
      expiring_soon_count: 0,
      low_stock_count: 0,
      expired_items: [],
      expiring_soon_items: [],
      low_stock_items: [],
      recent_bills: demo.bills.slice(0, 5),
    };
  }
  return djangoFetch("/api/admin/erp/summary/", { auth: true });
}

export async function fetchErpParties(partyType = "") {
  if (!isDjangoApiConfigured) {
    const demo = loadDemoErp();
    if (!partyType) return demo.parties;
    return demo.parties.filter((p) => p.party_type === partyType);
  }
  const suffix = partyType ? `?party_type=${encodeURIComponent(partyType)}` : "";
  const res = await djangoFetch(`/api/admin/erp/parties/${suffix}`, { auth: true });
  return Array.isArray(res) ? res : res?.results || [];
}

export async function createErpParty(payload) {
  if (!isDjangoApiConfigured) {
    const demo = loadDemoErp();
    const created = {
      id: Date.now(),
      ...payload,
      balance_due: Number(payload.opening_balance || 0),
      created_at: new Date().toISOString(),
    };
    demo.parties.unshift(created);
    saveDemoErp(demo);
    return created;
  }
  return djangoFetch("/api/admin/erp/parties/", {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export async function deleteErpParty(partyId) {
  if (!isDjangoApiConfigured) {
    const demo = loadDemoErp();
    demo.parties = demo.parties.filter((p) => p.id !== partyId);
    saveDemoErp(demo);
    return;
  }
  return djangoFetch(`/api/admin/erp/parties/${partyId}/`, {
    method: "DELETE",
    auth: true,
  });
}

export async function recordErpPartyPayment(partyId, amount) {
  if (!isDjangoApiConfigured) {
    const demo = loadDemoErp();
    demo.parties = demo.parties.map((p) =>
      p.id === partyId
        ? { ...p, balance_due: Math.max(0, Number(p.balance_due || 0) - Number(amount || 0)) }
        : p
    );
    saveDemoErp(demo);
    return demo.parties.find((p) => p.id === partyId);
  }
  return djangoFetch(`/api/admin/erp/parties/${partyId}/record-payment/`, {
    method: "POST",
    auth: true,
    body: { amount },
  });
}

export async function fetchErpPurchases() {
  if (!isDjangoApiConfigured) {
    return loadDemoErp().purchases;
  }
  const res = await djangoFetch("/api/admin/erp/purchases/", { auth: true });
  return Array.isArray(res) ? res : res?.results || [];
}

export async function createErpPurchase(payload) {
  if (!isDjangoApiConfigured) {
    const demo = loadDemoErp();
    const total = (payload.items || []).reduce((sum, item) => {
      const base = Number(item.qty || 1) * Number(item.purchase_rate || 0);
      return sum + base * (1 + Number(item.gst_percent || 0) / 100);
    }, 0);
    const paid = Math.min(total, Number(payload.amount_paid || 0));
    const created = {
      id: Date.now(),
      ...payload,
      total_amount: Number(total.toFixed(2)),
      amount_paid: Number(paid.toFixed(2)),
      balance_due: Number(Math.max(0, total - paid).toFixed(2)),
      created_at: new Date().toISOString(),
    };
    demo.purchases.unshift(created);
    saveDemoErp(demo);
    return created;
  }
  return djangoFetch("/api/admin/erp/purchases/", {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export async function fetchErpSaleBills() {
  if (!isDjangoApiConfigured) {
    return loadDemoErp().bills;
  }
  const res = await djangoFetch("/api/admin/erp/bills/", { auth: true });
  return Array.isArray(res) ? res : res?.results || [];
}

export async function createErpSaleBill(payload) {
  if (!isDjangoApiConfigured) {
    const demo = loadDemoErp();
    const subtotal = (payload.items || []).reduce(
      (sum, item) => sum + Number(item.qty || 1) * Number(item.unit_price || 0),
      0
    );
    const discPct = Number(payload.discount_percent || 0);
    const discAmt = (subtotal * discPct) / 100;
    const net = Math.max(0, subtotal - discAmt);
    const created = {
      id: Date.now(),
      bill_number: `INV-DEMO-${demo.bills.length + 1}`,
      bill_date: new Date().toISOString(),
      ...payload,
      subtotal: Number(subtotal.toFixed(2)),
      discount_amount: Number(discAmt.toFixed(2)),
      gst_amount: 0,
      net_total: Number(net.toFixed(2)),
      amount_paid: Number(payload.amount_paid ?? net),
      balance_due: Number(Math.max(0, net - Number(payload.amount_paid ?? net)).toFixed(2)),
    };
    demo.bills.unshift(created);
    saveDemoErp(demo);
    return created;
  }
  return djangoFetch("/api/admin/erp/bills/", {
    method: "POST",
    auth: true,
    body: payload,
  });
}
