import {
  djangoApiBaseUrl,
  djangoFetch,
  getDjangoAuth,
  isDjangoApiConfigured,
} from "../lib/djangoApi";
import { INITIAL_STORES } from "../data/sampleData";

export const DEFAULT_PLATFORM_PRICING = {
  self_update_plan_name: "Pharmacist Self-Update Plan",
  self_update_annual_price: 4999,
  self_update_description:
    "Pharmacist or store owner updates weekly stock & PTR/PTC prices themselves.",
  managed_plan_name: "Automatic & ReconMart Managed Plan",
  managed_annual_price: 9999,
  managed_description:
    "Automated stock updates plus dedicated weekly updates handled by ReconMart team.",
  support_email: "support@reconmart.com",
  support_phone: "",
  support_whatsapp: "",
  ai_assistant_enabled: true,
  ai_assistant_name: "ReconMart AI Assistant",
  ai_welcome_message:
    "Namaste! I am ReconMart AI. Ask me about store registration, UPFSDA QR compliance, annual plans, weekly stock upload, or connect with WhatsApp Support.",
  ai_custom_instructions: "",
  ai_provider_mode: "built_in",
};

export const DEFAULT_POPUP_CONFIG = {
  is_enabled: true,
  badge_text: "Limited Launch Offer",
  title: "Register Your Pharmacy & Go Live with UPFSDA QR!",
  subtitle:
    "Launch your verified medicine price transparency & Counter QR standee portal in under 2 minutes.",
  offer_highlight:
    "Special Offer: 7-Day Free Trial + Priority Onboarding Support Included",
  coupon_code: "RECON2026",
  highlights:
    "Instant UPFSDA Counter QR Code & Printable Standee\nSelf-Update & Auto-Managed Annual Plans Available\nVerified Pharmacist Photo & Dual License Display",
  cta_label: "Register Store Now",
  cta_link: "/register",
  dismiss_label: "Maybe Later",
  theme_style: "emerald",
  layout_style: "center_modal",
  card_radius: "rounded",
  delay_seconds: 1,
  show_frequency: "once_per_session",
  popup_version: 1,
};

export async function fetchPublicPopup() {
  if (!isDjangoApiConfigured) {
    return DEFAULT_POPUP_CONFIG;
  }
  try {
    const data = await djangoFetch("/api/public/popup/");
    return {
      ...DEFAULT_POPUP_CONFIG,
      ...(data || {}),
    };
  } catch {
    return DEFAULT_POPUP_CONFIG;
  }
}

export async function fetchPlatformPopup() {
  if (!isDjangoApiConfigured) {
    return DEFAULT_POPUP_CONFIG;
  }
  return djangoFetch("/api/platform/popup/", { auth: true });
}

export async function updatePlatformPopup(patch) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to update registration popup.");
  }
  return djangoFetch("/api/platform/popup/", {
    method: "PATCH",
    auth: true,
    body: patch,
  });
}

export async function fetchPublicPricing() {
  if (!isDjangoApiConfigured) {
    return DEFAULT_PLATFORM_PRICING;
  }
  try {
    const data = await djangoFetch("/api/public/pricing/");
    return {
      ...DEFAULT_PLATFORM_PRICING,
      ...(data || {}),
    };
  } catch {
    return DEFAULT_PLATFORM_PRICING;
  }
}

export async function fetchPlatformPricing() {
  if (!isDjangoApiConfigured) {
    return DEFAULT_PLATFORM_PRICING;
  }
  return djangoFetch("/api/platform/pricing/", { auth: true });
}

export async function updatePlatformPricing(patch) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to update platform pricing.");
  }
  return djangoFetch("/api/platform/pricing/", {
    method: "PATCH",
    auth: true,
    body: patch,
  });
}

export async function fetchPlatformOverview() {
  if (!isDjangoApiConfigured) {
    const totalMedicines = INITIAL_STORES.reduce(
      (sum, s) => sum + (s.medicines?.length || 0),
      0
    );
    const inStock = INITIAL_STORES.reduce(
      (sum, s) =>
        sum +
        (s.medicines || []).filter((m) => m.stockStatus === "Available").length,
      0
    );
    return {
      total_pharmacies: INITIAL_STORES.length,
      active_pharmacies: INITIAL_STORES.length,
      inactive_pharmacies: 0,
      retail_count: INITIAL_STORES.filter(
        (s) => !String(s.pharmacyType || "").toLowerCase().includes("hospital")
      ).length,
      hospital_count: INITIAL_STORES.filter((s) =>
        String(s.pharmacyType || "").toLowerCase().includes("hospital")
      ).length,
      weekly_compliant_count: INITIAL_STORES.length,
      overdue_count: 0,
      total_medicines: totalMedicines,
      in_stock_medicines: inStock,
      out_of_stock_medicines: totalMedicines - inStock,
      plan_breakdown: {
        TRIAL: 0,
        RETAIL_ANNUAL: 1,
        HOSPITAL_ANNUAL: 1,
      },
      pricing: DEFAULT_PLATFORM_PRICING,
      popup: DEFAULT_POPUP_CONFIG,
      recent_logs: [],
      isDemoFallback: true,
    };
  }

  return djangoFetch("/api/platform/overview/", { auth: true });
}

export async function fetchPlatformPharmacies(filters = {}) {
  if (!isDjangoApiConfigured) {
    return INITIAL_STORES.map((s, idx) => ({
      id: idx + 1,
      slug: s.slug,
      name: s.pharmacyName,
      pharmacy_type: String(s.pharmacyType || "")
        .toLowerCase()
        .includes("hospital")
        ? "HOSPITAL"
        : "RETAIL",
      hospital_name: s.hospitalName || "",
      license_no: s.drugLicenseNumber,
      second_license_no: s.secondDrugLicenseNumber || "",
      license_holder_name: s.licenseHolderName,
      license_document_url: s.licenseDocumentUrl || "",
      store_logo_url: s.storeLogoUrl || "",
      hospital_logo_url: s.hospitalLogoUrl || "",
      address: s.premisesAddress,
      pincode: s.pincode || "",
      district: s.district || "Lucknow",
      state: s.state || "Uttar Pradesh",
      phone: s.phone,
      email: s.email || "",
      opening_hours: s.timings || "",
      qr_code_url: "",
      public_url: `/${s.slug}/home`,
      plan_type: idx === 1 ? "HOSPITAL_ANNUAL" : "RETAIL_ANNUAL",
      is_active: true,
      block_reason: "",
      blocked_at: null,
      last_stock_updated_at: new Date().toISOString(),
      is_weekly_compliant: true,
      owner_email: s.email || "",
      owner_username: s.slug.toLowerCase(),
      active_pharmacist: {
        name: s.pharmacist?.name || "",
        registration_no: s.pharmacist?.registrationNumber || "",
        council_name: s.pharmacist?.qualification || "",
        photo_url: s.pharmacist?.photoUrl || "",
        certificate_doc_url: s.pharmacist?.certificateUrl || "",
      },
      medicines_count: s.medicines?.length || 0,
      in_stock_count: (s.medicines || []).filter(
        (m) => m.stockStatus === "Available"
      ).length,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
  }

  const params = new URLSearchParams();
  params.set("page_size", "500");
  if (filters.search) params.set("search", filters.search.trim());
  if (filters.is_active !== undefined && filters.is_active !== "all") {
    params.set("is_active", filters.is_active);
  }
  if (filters.pharmacy_type && filters.pharmacy_type !== "all") {
    params.set("pharmacy_type", filters.pharmacy_type);
  }
  if (filters.plan_type && filters.plan_type !== "all") {
    params.set("plan_type", filters.plan_type);
  }
  if (filters.compliance && filters.compliance !== "all") {
    params.set("compliance", filters.compliance);
  }
  if (filters.ordering) {
    params.set("ordering", filters.ordering);
  }

  const allStores = [];
  let page = 1;
  while (page <= 20) {
    params.set("page", String(page));
    const data = await djangoFetch(`/api/platform/pharmacies/?${params.toString()}`, {
      auth: true,
    });
    if (Array.isArray(data)) return data;
    const rows = data?.results || [];
    allStores.push(...rows);
    if (!data?.next || rows.length === 0) break;
    page += 1;
  }
  return allStores;
}

export async function fetchPlatformPharmacyDetail(pharmacyId) {
  if (!isDjangoApiConfigured) {
    const list = await fetchPlatformPharmacies();
    const found = list.find((item) => item.id === pharmacyId) || list[0];
    return { pharmacy: found, medicines: [], logs: [] };
  }
  return djangoFetch(`/api/platform/pharmacies/${pharmacyId}/`, { auth: true });
}

export async function updatePlatformPharmacy(pharmacyId, patch) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to update platform stores.");
  }
  return djangoFetch(`/api/platform/pharmacies/${pharmacyId}/`, {
    method: "PATCH",
    auth: true,
    body: patch,
  });
}

export async function deletePlatformPharmacy(pharmacyId) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to delete platform stores.");
  }
  return djangoFetch(`/api/platform/pharmacies/${pharmacyId}/`, {
    method: "DELETE",
    auth: true,
  });
}

export async function regeneratePlatformPharmacyQr(pharmacyId) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to regenerate QR codes.");
  }
  return djangoFetch(`/api/platform/pharmacies/${pharmacyId}/regenerate-qr/`, {
    method: "POST",
    auth: true,
  });
}

export async function sendPlatformPharmacyEmail(pharmacyId, email = "") {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to send portal emails.");
  }
  return djangoFetch(`/api/platform/pharmacies/${pharmacyId}/send-portal-email/`, {
    method: "POST",
    auth: true,
    body: email ? { email } : {},
  });
}

export async function submitPublicSupportRequest(payload) {
  if (!isDjangoApiConfigured) {
    return {
      detail:
        "Support message recorded (demo preview). Email support@reconmart.com for live assistance.",
      ticket: { id: Date.now(), ...payload, status: "OPEN" },
    };
  }
  return djangoFetch("/api/public/support-request/", {
    method: "POST",
    body: payload,
  });
}

export async function fetchPlatformSupportRequests(statusFilter = "all") {
  if (!isDjangoApiConfigured) {
    return [];
  }
  const suffix =
    statusFilter && statusFilter !== "all"
      ? `?status=${encodeURIComponent(statusFilter)}`
      : "";
  const data = await djangoFetch(`/api/platform/support-requests/${suffix}`, {
    auth: true,
  });
  return Array.isArray(data) ? data : data?.results || [];
}

export async function updatePlatformSupportRequest(ticketId, patch) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to update support requests.");
  }
  return djangoFetch(`/api/platform/support-requests/${ticketId}/`, {
    method: "PATCH",
    auth: true,
    body: patch,
  });
}

export async function deletePlatformSupportRequest(ticketId) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to delete support requests.");
  }
  return djangoFetch(`/api/platform/support-requests/${ticketId}/`, {
    method: "DELETE",
    auth: true,
  });
}

export async function sendPlatformBroadcastEmail(payload) {
  if (!isDjangoApiConfigured) {
    return {
      detail: "Preview mode: broadcast email simulated.",
      sent_count: 1,
      skipped_count: 0,
      failed: [],
    };
  }
  return djangoFetch("/api/platform/send-email/", {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export async function sendPublicAIChatMessage({
  message,
  history = [],
  store_slug = "",
}) {
  if (!isDjangoApiConfigured) {
    return {
      reply:
        "Namaste! ReconMart AI helps with store registration, UPFSDA QR compliance, annual plans (₹4,999/yr Self-Update & ₹9,999/yr Managed), weekly stock CSV upload, and WhatsApp Support.",
      provider: "built_in",
      assistant_name: DEFAULT_PLATFORM_PRICING.ai_assistant_name,
      suggestions: [
        "Annual plan pricing kya hai?",
        "How do I register my store?",
        "Connect on WhatsApp Support",
      ],
      whatsapp_handoff_text: `Hello ReconMart Support Team, regarding: ${message}`,
      support_whatsapp: DEFAULT_PLATFORM_PRICING.support_whatsapp,
      support_whatsapp_digits: "",
      support_email: DEFAULT_PLATFORM_PRICING.support_email,
      support_phone: DEFAULT_PLATFORM_PRICING.support_phone,
    };
  }
  return djangoFetch("/api/public/ai-chat/", {
    method: "POST",
    body: {
      message,
      history,
      store_slug,
    },
  });
}

async function runBrowserTesseractOcr(file, onProgress) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m) => {
      if (onProgress && m?.status) {
        const pct = typeof m.progress === "number" ? Math.round(m.progress * 100) : null;
        onProgress(pct !== null ? `${m.status} (${pct}%)` : m.status);
      }
    },
  });
  try {
    const result = await worker.recognize(file);
    return String(result?.data?.text || "").trim();
  } finally {
    await worker.terminate();
  }
}

export async function extractPlatformOcrStock({
  file = null,
  ocrText = "",
  onProgress,
}) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required for Super-Admin OCR extraction.");
  }

  const formData = new FormData();
  if (file) formData.append("image", file);
  if (ocrText.trim()) formData.append("ocr_text", ocrText.trim());

  if (onProgress) onProgress("Uploading photo to ReconMart OCR...");
  const initialRes = await djangoFetch("/api/platform/ocr/extract/", {
    method: "POST",
    auth: true,
    body: formData,
  });

  if (initialRes?.needs_client_ocr && file) {
    if (onProgress) onProgress("Running browser Tesseract OCR on photo...");
    const recognizedText = await runBrowserTesseractOcr(file, onProgress);
    if (!recognizedText) {
      return {
        engine: "client_tesseract",
        raw_text: "",
        rows: [],
        needs_client_ocr: false,
      };
    }
    if (onProgress) onProgress("Parsing extracted medicine rows...");
    const parsedRes = await djangoFetch("/api/platform/ocr/extract/", {
      method: "POST",
      auth: true,
      body: { ocr_text: recognizedText },
    });
    return {
      ...parsedRes,
      engine: "browser_tesseract_ocr",
    };
  }

  return initialRes;
}

export async function commitPlatformOcrStock({
  pharmacy_id,
  rows,
  stock_mode = "set",
}) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required for Super-Admin OCR stock update.");
  }
  return djangoFetch("/api/platform/ocr/commit/", {
    method: "POST",
    auth: true,
    body: { pharmacy_id, rows, stock_mode },
  });
}

export async function fetchPublicSoftwareReleases() {
  if (!isDjangoApiConfigured) {
    return [];
  }
  try {
    const data = await djangoFetch("/api/public/software/");
    return Array.isArray(data) ? data : data?.results || [];
  } catch {
    return [];
  }
}

export async function fetchPlatformSoftwareReleases() {
  if (!isDjangoApiConfigured) {
    return [];
  }
  const data = await djangoFetch("/api/platform/software/", { auth: true });
  return Array.isArray(data) ? data : data?.results || [];
}

const CHUNK_THRESHOLD_BYTES = 20 * 1024 * 1024; // 20 MB -> switch to 5 MB chunks (bypasses 100 MB Cloudflare proxy limit)
const CHUNK_SIZE_BYTES = 5 * 1024 * 1024;

export async function uploadPlatformSoftwareRelease(formData, onProgress) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to upload software installers.");
  }

  const file = formData.get("installer_file");
  if (file && file.size > CHUNK_THRESHOLD_BYTES) {
    const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE_BYTES);

    for (let idx = 0; idx < totalChunks; idx += 1) {
      const start = idx * CHUNK_SIZE_BYTES;
      const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
      const chunkBlob = file.slice(start, end);

      const chunkFd = new FormData();
      chunkFd.append("upload_id", uploadId);
      chunkFd.append("chunk_index", String(idx));
      chunkFd.append("total_chunks", String(totalChunks));
      chunkFd.append("chunk", chunkBlob, `${file.name}.part${idx}`);

      await djangoFetch("/api/platform/software/chunk/", {
        method: "POST",
        auth: true,
        body: chunkFd,
      });

      if (onProgress) {
        const pct = Math.min(98, Math.round(((idx + 1) / totalChunks) * 98));
        onProgress(pct);
      }
    }

    const completePayload = {
      upload_id: uploadId,
      total_chunks: totalChunks,
      file_name: file.name,
      software_name: formData.get("software_name") || "ReconMart Pharmacy POS Software",
      version: formData.get("version") || "1.0.0",
      platform: formData.get("platform") || "WINDOWS_DESKTOP",
      description: formData.get("description") || "",
      release_notes: formData.get("release_notes") || "",
      external_download_url: formData.get("external_download_url") || "",
      is_latest: formData.get("is_latest") !== "false",
      is_active: formData.get("is_active") !== "false",
    };

    const result = await djangoFetch("/api/platform/software/chunk-complete/", {
      method: "POST",
      auth: true,
      body: completePayload,
    });
    if (onProgress) onProgress(100);
    return result;
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${djangoApiBaseUrl}/api/platform/software/`, true);

    const session = getDjangoAuth();
    if (session?.access) {
      xhr.setRequestHeader("Authorization", `Bearer ${session.access}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let data = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(
          new Error(
            data?.detail || `Upload failed (HTTP ${xhr.status}).`
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading installer file."));
    };

    xhr.send(formData);
  });
}

export async function updatePlatformSoftwareRelease(releaseId, patch) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to update software releases.");
  }
  return djangoFetch(`/api/platform/software/${releaseId}/`, {
    method: "PATCH",
    auth: true,
    body: patch,
  });
}

export async function deletePlatformSoftwareRelease(releaseId) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API is required to delete software releases.");
  }
  return djangoFetch(`/api/platform/software/${releaseId}/`, {
    method: "DELETE",
    auth: true,
  });
}
