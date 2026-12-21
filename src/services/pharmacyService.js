import {
  djangoApiBaseUrl,
  djangoFetch,
  isDjangoApiConfigured,
} from "../lib/djangoApi";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { INITIAL_STORES } from "../data/sampleData";

export function normalizeSlug(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 80);
}

function mapDjangoMedicine(med) {
  return {
    id: med.id,
    manufacturerName: med.manufacturer_name,
    brandName: med.brand_name,
    genericName: med.generic_drug_name,
    batchNumber: med.batch_number || "",
    expiryDate: med.expiry_date || "",
    category: med.category || "All Medicines",
    ptr: Number(med.ptr_price),
    ptc: Number(med.ptc_price),
    mrp:
      med.mrp_price !== null && med.mrp_price !== undefined
        ? Number(med.mrp_price)
        : null,
    stockQuantity: Number(med.stock_quantity ?? 0),
    stockStatus: med.in_stock ? "Available" : "Out of Stock",
    updatedAt: med.updated_at,
  };
}

function mapDjangoStore(storePayload, medList = []) {
  const pharm = storePayload.active_pharmacist || {};
  return {
    id: storePayload.id,
    slug: storePayload.slug,
    pharmacyName: storePayload.name,
    pharmacyType:
      storePayload.pharmacy_type === "HOSPITAL"
        ? "Hospital / In-Patient Pharmacy"
        : "Retail Medical Store",
    pharmacyTypeCode: storePayload.pharmacy_type,
    hospitalName: storePayload.hospital_name || "",
    drugLicenseNumber: storePayload.license_no,
    secondDrugLicenseNumber: storePayload.second_license_no || "",
    licenseHolderName: storePayload.license_holder_name,
    licenseDocumentUrl: storePayload.license_document_url || "",
    storeLogoUrl: storePayload.store_logo_url || "",
    hospitalLogoUrl: storePayload.hospital_logo_url || "",
    premisesAddress: storePayload.address,
    pincode: storePayload.pincode || "",
    district: storePayload.district || "",
    state: storePayload.state || "Uttar Pradesh",
    phone: storePayload.phone,
    email: storePayload.email || "",
    timings: storePayload.opening_hours || "9:00 AM - 10:00 PM",
    fsdaOrderRef: "UP FDA Order Dated 01/10/2026",
    qrCodeUrl: storePayload.qr_code_url || "",
    lastUpdated: storePayload.last_stock_updated_at
      ? new Date(storePayload.last_stock_updated_at)
      : new Date(),
    pharmacist: {
      name: pharm.name || "Appointed Pharmacist",
      registrationNumber: pharm.registration_no || "",
      qualification: pharm.council_name || "UP State Pharmacy Council",
      verified: true,
      photoUrl: pharm.photo_url || "",
      certificateUrl: pharm.certificate_doc_url || "",
    },
    medicines: medList.map(mapDjangoMedicine),
  };
}

export function mapMedicineRow(row) {
  return {
    id: row.id,
    storeId: row.store_id,
    manufacturerName: row.manufacturer_name,
    brandName: row.brand_name,
    genericName: row.generic_name,
    batchNumber: row.batch_number || "",
    expiryDate: row.expiry_date || "",
    category: row.category || "Antibiotics & IV",
    ptr: Number(row.ptr),
    ptc: Number(row.ptc),
    mrp: row.mrp !== null && row.mrp !== undefined ? Number(row.mrp) : null,
    stockStatus: row.stock_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapStoreRow(row, medicineRows = []) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    slug: row.slug,
    pharmacyName: row.pharmacy_name,
    pharmacyType: row.pharmacy_type,
    hospitalName: row.hospital_name || "",
    storeLogoUrl: row.store_logo_url || "",
    hospitalLogoUrl: row.hospital_logo_url || "",
    drugLicenseNumber: row.drug_license_number,
    secondDrugLicenseNumber: row.second_drug_license_number || "",
    licenseHolderName: row.license_holder_name,
    licenseDocumentUrl: row.license_document_url || "",
    storeLogoUrl: row.store_logo_url || "",
    hospitalLogoUrl: row.hospital_logo_url || "",
    premisesAddress: row.premises_address,
    phone: row.phone,
    email: row.email || "",
    timings: row.timings,
    fsdaOrderRef: row.fsda_order_ref,
    lastUpdated: row.last_stock_updated_at
      ? new Date(row.last_stock_updated_at)
      : new Date(row.updated_at || Date.now()),
    pharmacist: {
      name: row.pharmacist_name,
      registrationNumber: row.pharmacist_reg_no,
      qualification: row.pharmacist_qualification,
      verified: Boolean(row.pharmacist_verified),
      photoUrl: row.pharmacist_photo_url || "",
      certificateUrl: row.pharmacist_certificate_url || "",
    },
    medicines: medicineRows.map(mapMedicineRow),
  };
}

function mapStoreInputToColumns(data) {
  const cols = {};
  if (data.slug !== undefined) cols.slug = normalizeSlug(data.slug);
  if (data.pharmacyName !== undefined) cols.pharmacy_name = data.pharmacyName.trim();
  if (data.pharmacyType !== undefined) cols.pharmacy_type = data.pharmacyType.trim();
  if (data.hospitalName !== undefined) cols.hospital_name = data.hospitalName.trim();
  if (data.drugLicenseNumber !== undefined)
    cols.drug_license_number = data.drugLicenseNumber.trim();
  if (data.secondDrugLicenseNumber !== undefined)
    cols.second_drug_license_number = data.secondDrugLicenseNumber.trim();
  if (data.licenseHolderName !== undefined)
    cols.license_holder_name = data.licenseHolderName.trim();
  if (data.licenseDocumentUrl !== undefined)
    cols.license_document_url = data.licenseDocumentUrl;
  if (data.storeLogoUrl !== undefined) cols.store_logo_url = data.storeLogoUrl;
  if (data.hospitalLogoUrl !== undefined)
    cols.hospital_logo_url = data.hospitalLogoUrl;
  if (data.premisesAddress !== undefined)
    cols.premises_address = data.premisesAddress.trim();
  if (data.phone !== undefined) cols.phone = data.phone.trim();
  if (data.email !== undefined) cols.email = data.email.trim();
  if (data.timings !== undefined) cols.timings = data.timings.trim();
  if (data.fsdaOrderRef !== undefined) cols.fsda_order_ref = data.fsdaOrderRef.trim();
  if (data.pharmacistName !== undefined)
    cols.pharmacist_name = data.pharmacistName.trim();
  if (data.pharmacistRegNo !== undefined)
    cols.pharmacist_reg_no = data.pharmacistRegNo.trim();
  if (data.pharmacistQualification !== undefined)
    cols.pharmacist_qualification = data.pharmacistQualification.trim();
  if (data.pharmacistPhotoUrl !== undefined)
    cols.pharmacist_photo_url = data.pharmacistPhotoUrl;
  if (data.pharmacistCertificateUrl !== undefined)
    cols.pharmacist_certificate_url = data.pharmacistCertificateUrl;
  if (data.pharmacistVerified !== undefined)
    cols.pharmacist_verified = Boolean(data.pharmacistVerified);
  return cols;
}

// ---------------------------------------------------------------------------
// Email OTP & Registration Helpers
// ---------------------------------------------------------------------------

const PREVIEW_OTP_STORAGE_KEY = "reconmart_preview_email_otp";

export async function sendRegistrationEmailOtp(email) {
  const cleanEmail = email.trim().toLowerCase();

  if (isDjangoApiConfigured) {
    return djangoFetch("/api/auth/send-email-otp/", {
      method: "POST",
      body: { email: cleanEmail },
    });
  }

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: { shouldCreateUser: true },
    });
    if (error) throw error;
    return { detail: `Verification OTP sent to ${cleanEmail}.` };
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  if (typeof window !== "undefined") {
    sessionStorage.setItem(
      PREVIEW_OTP_STORAGE_KEY,
      JSON.stringify({ email: cleanEmail, code, expiresAt: Date.now() + 600000 })
    );
  }
  return {
    detail: `Preview OTP generated for ${cleanEmail}.`,
    dev_otp: code,
  };
}

export async function verifyRegistrationEmailOtp(email, otp) {
  const cleanEmail = email.trim().toLowerCase();
  const cleanOtp = otp.trim();

  if (isDjangoApiConfigured) {
    return djangoFetch("/api/auth/verify-email-otp/", {
      method: "POST",
      body: { email: cleanEmail, otp: cleanOtp },
    });
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanOtp,
      type: "email",
    });
    if (error) throw error;
    return { verified: true, session: data.session, user: data.user };
  }

  if (typeof window !== "undefined") {
    const raw = sessionStorage.getItem(PREVIEW_OTP_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (
      parsed &&
      parsed.email === cleanEmail &&
      parsed.code === cleanOtp &&
      Date.now() <= parsed.expiresAt
    ) {
      return { verified: true };
    }
  }
  throw new Error("Invalid or expired preview OTP.");
}

export async function registerPharmacyWithDjango(payload) {
  const fd = new FormData();
  fd.append("email", payload.email.trim().toLowerCase());
  fd.append("email_otp", (payload.emailOtp || "").trim());
  fd.append("password", payload.password);
  fd.append("name", payload.pharmacyName.trim());
  if (payload.slug) fd.append("slug", normalizeSlug(payload.slug));
  fd.append("pharmacy_type", payload.pharmacyTypeCode || "RETAIL");
  if (payload.hospitalName !== undefined) {
    fd.append("hospital_name", payload.hospitalName.trim());
  }
  fd.append("license_no", payload.drugLicenseNumber.trim());
  if (payload.secondDrugLicenseNumber !== undefined) {
    fd.append("second_license_no", payload.secondDrugLicenseNumber.trim());
  }
  fd.append("license_holder_name", payload.licenseHolderName.trim());
  fd.append("address", payload.premisesAddress.trim());
  fd.append("pincode", (payload.pincode || "").trim());
  fd.append("district", (payload.district || "Lucknow").trim());
  fd.append("state", (payload.state || "Uttar Pradesh").trim());
  fd.append("phone", payload.phone.trim());
  fd.append("opening_hours", (payload.timings || "9:00 AM - 10:00 PM").trim());
  fd.append("plan_type", payload.planType || "TRIAL");
  fd.append("pharmacist_name", payload.pharmacistName.trim());
  fd.append("pharmacist_registration_no", payload.pharmacistRegNo.trim());
  fd.append(
    "pharmacist_council_name",
    (payload.pharmacistQualification || "UP State Pharmacy Council").trim()
  );

  if (payload.licenseDocumentFile) {
    fd.append("license_document", payload.licenseDocumentFile);
  }
  if (payload.storeLogoFile) {
    fd.append("store_logo", payload.storeLogoFile);
  }
  if (payload.hospitalLogoFile) {
    fd.append("hospital_logo", payload.hospitalLogoFile);
  }
  if (payload.pharmacistPhotoFile) {
    fd.append("pharmacist_photo", payload.pharmacistPhotoFile);
  }
  if (payload.pharmacistCertificateFile) {
    fd.append("pharmacist_certificate_doc", payload.pharmacistCertificateFile);
  }

  return djangoFetch("/api/auth/register-pharmacy/", {
    method: "POST",
    body: fd,
  });
}

async function uploadToSupabaseAssets(folder, file) {
  if (!file || !supabase) return "";
  const ext = (file.name.split(".").pop() || "bin").toLowerCase();
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from("pharmacy-assets")
    .upload(path, file, { upsert: true });
  if (error) throw error;
  const { data } = supabase.storage.from("pharmacy-assets").getPublicUrl(path);
  return data.publicUrl;
}

// ---------------------------------------------------------------------------
// Public Directory & Store Endpoints
// ---------------------------------------------------------------------------

async function fetchAllPaginatedResults(basePath, options = {}, pageSize = 1000) {
  const allRows = [];
  let page = 1;
  const maxPages = 50;

  while (page <= maxPages) {
    const separator = basePath.includes("?") ? "&" : "?";
    const pathWithQuery = `${basePath}${separator}page_size=${pageSize}&page=${page}`;
    const payload = await djangoFetch(pathWithQuery, options);
    if (Array.isArray(payload)) {
      return payload;
    }
    const pageRows = payload?.results || [];
    allRows.push(...pageRows);
    if (!payload?.next || pageRows.length === 0) {
      break;
    }
    page += 1;
  }

  return allRows;
}

export async function fetchPublicStoreDirectory() {
  if (isDjangoApiConfigured) {
    const rows = await fetchAllPaginatedResults("/api/public/directory/", {}, 500);
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      pharmacyName: row.name,
      pharmacyType:
        row.pharmacy_type === "HOSPITAL"
          ? "Hospital / In-Patient Pharmacy"
          : "Retail Medical Store",
      pharmacyTypeCode: row.pharmacy_type,
      hospitalName: row.hospital_name || "",
      storeLogoUrl: row.store_logo_url || "",
      hospitalLogoUrl: row.hospital_logo_url || "",
      drugLicenseNumber: row.license_no,
      secondDrugLicenseNumber: row.second_license_no || "",
      premisesAddress: row.address,
      district: row.district,
      pharmacistName: row.pharmacist_name || "",
      isDemoFallback: false,
    }));
  }

  if (!isSupabaseConfigured) {
    return INITIAL_STORES.map((s) => ({
      id: s.id,
      slug: s.slug,
      pharmacyName: s.pharmacyName,
      pharmacyType: s.pharmacyType,
      hospitalName: s.hospitalName || "",
      storeLogoUrl: s.storeLogoUrl || "",
      hospitalLogoUrl: s.hospitalLogoUrl || "",
      drugLicenseNumber: s.drugLicenseNumber,
      secondDrugLicenseNumber: s.secondDrugLicenseNumber || "",
      premisesAddress: s.premisesAddress,
      pharmacistName: s.pharmacist.name,
      isDemoFallback: true,
    }));
  }

  const { data, error } = await supabase
    .from("stores")
    .select(
      "id, slug, pharmacy_name, pharmacy_type, hospital_name, store_logo_url, hospital_logo_url, drug_license_number, second_drug_license_number, premises_address, pharmacist_name"
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) throw error;
  return (data || []).map((row) => ({
    id: row.id,
    slug: row.slug,
    pharmacyName: row.pharmacy_name,
    pharmacyType: row.pharmacy_type,
    hospitalName: row.hospital_name || "",
    storeLogoUrl: row.store_logo_url || "",
    hospitalLogoUrl: row.hospital_logo_url || "",
    drugLicenseNumber: row.drug_license_number,
    secondDrugLicenseNumber: row.second_drug_license_number || "",
    premisesAddress: row.premises_address,
    pharmacistName: row.pharmacist_name,
    isDemoFallback: false,
  }));
}

export async function fetchPublicStoreBySlug(rawSlug) {
  const cleanSlug = normalizeSlug(rawSlug);
  if (!cleanSlug) return null;

  if (isDjangoApiConfigured) {
    try {
      const storePayload = await djangoFetch(`/api/public/store/${cleanSlug}/`, {
        cache: "no-store",
      });
      const medRows = await fetchAllPaginatedResults(
        `/api/public/store/${cleanSlug}/medicines/`,
        { cache: "no-store" },
        1000
      );
      return { ...mapDjangoStore(storePayload, medRows), isDemoFallback: false };
    } catch (err) {
      if (
        err?.code === "STORE_BLOCKED" ||
        err?.data?.blocked ||
        err?.status === 403
      ) {
        throw err;
      }
      return null;
    }
  }

  if (!isSupabaseConfigured) {
    const fallback = INITIAL_STORES.find(
      (s) => s.slug.toUpperCase() === cleanSlug
    );
    if (!fallback) return null;
    return { ...fallback, lastUpdated: new Date(), isDemoFallback: true };
  }

  const { data: storeRow, error: storeErr } = await supabase
    .from("stores")
    .select("*")
    .eq("slug", cleanSlug)
    .maybeSingle();

  if (storeErr) throw storeErr;
  if (!storeRow) return null;

  const { data: medRows, error: medErr } = await supabase
    .from("medicines")
    .select("*")
    .eq("store_id", storeRow.id)
    .order("created_at", { ascending: false });

  if (medErr) throw medErr;
  return { ...mapStoreRow(storeRow, medRows || []), isDemoFallback: false };
}

export async function checkSlugAvailable(rawSlug) {
  const cleanSlug = normalizeSlug(rawSlug);
  if (cleanSlug.length < 3) return false;

  if (isDjangoApiConfigured) {
    const data = await djangoFetch(
      `/api/public/directory/?search=${encodeURIComponent(cleanSlug)}`
    );
    const rows = Array.isArray(data) ? data : data?.results || [];
    return !rows.some((r) => String(r.slug).toUpperCase() === cleanSlug);
  }

  if (!isSupabaseConfigured) return true;

  const { data, error } = await supabase
    .from("stores")
    .select("id")
    .eq("slug", cleanSlug)
    .maybeSingle();

  if (error) throw error;
  return !data;
}

// ---------------------------------------------------------------------------
// Authenticated Store Admin Operations
// ---------------------------------------------------------------------------

export async function fetchMyStore(userId) {
  if (isDjangoApiConfigured) {
    const profile = await djangoFetch("/api/admin/pharmacy/profile/", {
      auth: true,
    });
    const meds = await fetchAllPaginatedResults(
      "/api/admin/medicines/",
      { auth: true },
      1000
    );
    return mapDjangoStore(profile, meds);
  }

  if (!isSupabaseConfigured || !userId) return null;

  const { data: storeRow, error: storeErr } = await supabase
    .from("stores")
    .select("*")
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (storeErr) throw storeErr;
  if (!storeRow) return null;

  const { data: medRows, error: medErr } = await supabase
    .from("medicines")
    .select("*")
    .eq("store_id", storeRow.id)
    .order("created_at", { ascending: false });

  if (medErr) throw medErr;
  return mapStoreRow(storeRow, medRows || []);
}

export async function createStoreProfile(userId, storeData) {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase is not configured. Add credentials to .env first.");
  }

  const [licenseDocUrl, storeLogoUrl, hospitalLogoUrl, pharmPhotoUrl, pharmCertUrl] =
    await Promise.all([
      storeData.licenseDocumentFile
        ? uploadToSupabaseAssets(`licenses/${userId}`, storeData.licenseDocumentFile)
        : Promise.resolve(storeData.licenseDocumentUrl || ""),
      storeData.storeLogoFile
        ? uploadToSupabaseAssets(`logos/stores/${userId}`, storeData.storeLogoFile)
        : Promise.resolve(storeData.storeLogoUrl || ""),
      storeData.hospitalLogoFile
        ? uploadToSupabaseAssets(
            `logos/hospitals/${userId}`,
            storeData.hospitalLogoFile
          )
        : Promise.resolve(storeData.hospitalLogoUrl || ""),
      storeData.pharmacistPhotoFile
        ? uploadToSupabaseAssets(`pharmacists/${userId}`, storeData.pharmacistPhotoFile)
        : Promise.resolve(storeData.pharmacistPhotoUrl || ""),
      storeData.pharmacistCertificateFile
        ? uploadToSupabaseAssets(
            `pharmacist_certs/${userId}`,
            storeData.pharmacistCertificateFile
          )
        : Promise.resolve(storeData.pharmacistCertificateUrl || ""),
    ]);

  const payload = {
    owner_id: userId,
    ...mapStoreInputToColumns({
      ...storeData,
      licenseDocumentUrl: licenseDocUrl,
      storeLogoUrl,
      hospitalLogoUrl,
      pharmacistPhotoUrl: pharmPhotoUrl,
      pharmacistCertificateUrl: pharmCertUrl,
    }),
  };

  const { data, error } = await supabase
    .from("stores")
    .insert(payload)
    .select("*")
    .single();

  if (error) throw error;
  return mapStoreRow(data, []);
}

export async function updateStoreProfile(storeId, patch) {
  if (isDjangoApiConfigured) {
    const hasFiles = Boolean(
      patch.licenseDocumentFile ||
        patch.storeLogoFile ||
        patch.hospitalLogoFile ||
        patch.pharmacistCertificateFile ||
        patch.pharmacistPhotoFile
    );

    let body;
    if (hasFiles) {
      const fd = new FormData();
      if (patch.pharmacyName !== undefined) fd.append("name", patch.pharmacyName);
      if (patch.pharmacyTypeCode !== undefined)
        fd.append("pharmacy_type", patch.pharmacyTypeCode);
      if (patch.hospitalName !== undefined)
        fd.append("hospital_name", patch.hospitalName);
      if (patch.drugLicenseNumber !== undefined)
        fd.append("license_no", patch.drugLicenseNumber);
      if (patch.secondDrugLicenseNumber !== undefined)
        fd.append("second_license_no", patch.secondDrugLicenseNumber);
      if (patch.licenseHolderName !== undefined)
        fd.append("license_holder_name", patch.licenseHolderName);
      if (patch.premisesAddress !== undefined)
        fd.append("address", patch.premisesAddress);
      if (patch.pincode !== undefined) fd.append("pincode", patch.pincode);
      if (patch.district !== undefined) fd.append("district", patch.district);
      if (patch.state !== undefined) fd.append("state", patch.state);
      if (patch.phone !== undefined) fd.append("phone", patch.phone);
      if (patch.email !== undefined) fd.append("email", patch.email);
      if (patch.timings !== undefined) fd.append("opening_hours", patch.timings);
      if (patch.pharmacistName !== undefined)
        fd.append("pharmacist_name", patch.pharmacistName);
      if (patch.pharmacistRegNo !== undefined)
        fd.append("pharmacist_registration_no", patch.pharmacistRegNo);
      if (patch.pharmacistQualification !== undefined)
        fd.append("pharmacist_council_name", patch.pharmacistQualification);
      if (patch.licenseDocumentFile)
        fd.append("license_document", patch.licenseDocumentFile);
      if (patch.storeLogoFile) fd.append("store_logo", patch.storeLogoFile);
      else if (patch.clearStoreLogo) fd.append("clear_store_logo", "true");
      if (patch.hospitalLogoFile)
        fd.append("hospital_logo", patch.hospitalLogoFile);
      else if (patch.clearHospitalLogo) fd.append("clear_hospital_logo", "true");
      if (patch.pharmacistPhotoFile)
        fd.append("pharmacist_photo", patch.pharmacistPhotoFile);
      if (patch.pharmacistCertificateFile)
        fd.append("pharmacist_certificate_doc", patch.pharmacistCertificateFile);
      body = fd;
    } else {
      body = {};
      if (patch.pharmacyName !== undefined) body.name = patch.pharmacyName;
      if (patch.pharmacyTypeCode !== undefined)
        body.pharmacy_type = patch.pharmacyTypeCode;
      if (patch.hospitalName !== undefined)
        body.hospital_name = patch.hospitalName;
      if (patch.drugLicenseNumber !== undefined)
        body.license_no = patch.drugLicenseNumber;
      if (patch.secondDrugLicenseNumber !== undefined)
        body.second_license_no = patch.secondDrugLicenseNumber;
      if (patch.licenseHolderName !== undefined)
        body.license_holder_name = patch.licenseHolderName;
      if (patch.premisesAddress !== undefined) body.address = patch.premisesAddress;
      if (patch.pincode !== undefined) body.pincode = patch.pincode;
      if (patch.district !== undefined) body.district = patch.district;
      if (patch.state !== undefined) body.state = patch.state;
      if (patch.phone !== undefined) body.phone = patch.phone;
      if (patch.email !== undefined) body.email = patch.email;
      if (patch.timings !== undefined) body.opening_hours = patch.timings;
      if (patch.pharmacistName !== undefined)
        body.pharmacist_name = patch.pharmacistName;
      if (patch.pharmacistRegNo !== undefined)
        body.pharmacist_registration_no = patch.pharmacistRegNo;
      if (patch.pharmacistQualification !== undefined)
        body.pharmacist_council_name = patch.pharmacistQualification;
      if (patch.clearStoreLogo) body.clear_store_logo = true;
      if (patch.clearHospitalLogo) body.clear_hospital_logo = true;
    }

    const updated = await djangoFetch("/api/admin/pharmacy/profile/", {
      method: "PATCH",
      auth: true,
      body,
    });
    const pharm = updated.active_pharmacist || {};
    return {
      slug: updated.slug,
      pharmacy_name: updated.name,
      pharmacy_type:
        updated.pharmacy_type === "HOSPITAL"
          ? "Hospital / In-Patient Pharmacy"
          : "Retail Medical Store",
      pharmacy_type_code: updated.pharmacy_type,
      hospital_name: updated.hospital_name || "",
      drug_license_number: updated.license_no,
      second_drug_license_number: updated.second_license_no || "",
      license_holder_name: updated.license_holder_name,
      license_document_url: updated.license_document_url || "",
      store_logo_url: updated.store_logo_url || "",
      hospital_logo_url: updated.hospital_logo_url || "",
      pincode: updated.pincode || "",
      district: updated.district || "",
      state: updated.state || "",
      phone: updated.phone,
      email: updated.email,
      timings: updated.opening_hours,
      premises_address: updated.address,
      qr_code_url: updated.qr_code_url || "",
      pharmacist_name: pharm.name || "",
      pharmacist_reg_no: pharm.registration_no || "",
      pharmacist_qualification: pharm.council_name || "",
      pharmacist_photo_url: pharm.photo_url || "",
      pharmacist_certificate_url: pharm.certificate_doc_url || "",
    };
  }

  if (!isSupabaseConfigured) {
    throw new Error("Supabase is not configured.");
  }

  const supabasePatch = { ...patch };
  if (patch.storeLogoFile) {
    supabasePatch.storeLogoUrl = await uploadToSupabaseAssets(
      `logos/stores/${storeId}`,
      patch.storeLogoFile
    );
  } else if (patch.clearStoreLogo) {
    supabasePatch.storeLogoUrl = "";
  }
  if (patch.hospitalLogoFile) {
    supabasePatch.hospitalLogoUrl = await uploadToSupabaseAssets(
      `logos/hospitals/${storeId}`,
      patch.hospitalLogoFile
    );
  } else if (patch.clearHospitalLogo) {
    supabasePatch.hospitalLogoUrl = "";
  }

  const columns = mapStoreInputToColumns(supabasePatch);
  const { data, error } = await supabase
    .from("stores")
    .update(columns)
    .eq("id", storeId)
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function regenerateStoreQr() {
  if (!isDjangoApiConfigured) {
    return null;
  }
  const updated = await djangoFetch("/api/admin/pharmacy/regenerate-qr/", {
    method: "POST",
    auth: true,
  });
  return {
    qrCodeUrl: updated.qr_code_url || "",
  };
}

export async function sendPortalEmailToOwner(email = "") {
  if (!isDjangoApiConfigured) {
    return {
      detail: `Portal & QR links prepared for ${email || "your registered email"}.`,
    };
  }
  return djangoFetch("/api/admin/pharmacy/send-portal-email/", {
    method: "POST",
    auth: true,
    body: email ? { email } : {},
  });
}

export async function bulkUploadMedicinesFile(file) {
  if (!isDjangoApiConfigured) {
    return null;
  }
  const fd = new FormData();
  fd.append("file", file);
  return djangoFetch("/api/admin/medicines/bulk-upload/", {
    method: "POST",
    auth: true,
    body: fd,
  });
}

export async function uploadPharmacistPhoto(storeId, file) {
  if (isDjangoApiConfigured) {
    const fd = new FormData();
    fd.append("pharmacist_photo", file);
    const updated = await djangoFetch("/api/admin/pharmacy/profile/", {
      method: "PATCH",
      auth: true,
      body: fd,
    });
    return updated?.active_pharmacist?.photo_url || "";
  }

  if (!isSupabaseConfigured) {
    throw new Error("Supabase is not configured.");
  }
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `pharmacists/${storeId}-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("pharmacy-assets")
    .upload(path, file, { upsert: true });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from("pharmacy-assets").getPublicUrl(path);
  const publicUrl = data.publicUrl;

  await updateStoreProfile(storeId, { pharmacistPhotoUrl: publicUrl });
  return publicUrl;
}

export async function addMedicine(storeId, med) {
  if (isDjangoApiConfigured) {
    const created = await djangoFetch("/api/admin/medicines/", {
      method: "POST",
      auth: true,
      body: {
        manufacturer_name: med.manufacturerName.trim(),
        brand_name: med.brandName.trim(),
        generic_drug_name: med.genericName.trim(),
        batch_number: (med.batchNumber || "").trim(),
        expiry_date: med.expiryDate ? med.expiryDate.trim() : null,
        category: med.category || "Antibiotics & IV",
        ptr_price: Number(med.ptr).toFixed(2),
        ptc_price: Number(med.ptc).toFixed(2),
        mrp_price:
          med.mrp !== undefined && med.mrp !== "" && med.mrp !== null
            ? Number(med.mrp).toFixed(2)
            : null,
        in_stock: (med.stockStatus || "Available") === "Available",
      },
    });
    return mapDjangoMedicine(created);
  }

  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");

  const { data, error } = await supabase
    .from("medicines")
    .insert({
      store_id: storeId,
      manufacturer_name: med.manufacturerName.trim(),
      brand_name: med.brandName.trim(),
      generic_name: med.genericName.trim(),
      batch_number: (med.batchNumber || "").trim(),
      expiry_date: med.expiryDate ? med.expiryDate.trim() : null,
      category: med.category || "Antibiotics & IV",
      ptr: Number(med.ptr),
      ptc: Number(med.ptc),
      mrp:
        med.mrp !== undefined && med.mrp !== "" && med.mrp !== null
          ? Number(med.mrp)
          : null,
      stock_status: med.stockStatus || "Available",
    })
    .select("*")
    .single();

  if (error) throw error;
  return mapMedicineRow(data);
}

export async function addMedicinesBatch(storeId, batch) {
  if (isDjangoApiConfigured) {
    const createdList = [];
    for (const med of batch) {
      const created = await addMedicine(storeId, med);
      createdList.push(created);
    }
    return createdList;
  }

  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");

  const rows = batch.map((med) => ({
    store_id: storeId,
    manufacturer_name: med.manufacturerName.trim(),
    brand_name: med.brandName.trim(),
    generic_name: med.genericName.trim(),
    batch_number: (med.batchNumber || "").trim(),
    expiry_date: med.expiryDate ? med.expiryDate.trim() : null,
    category: med.category || "Antibiotics & IV",
    ptr: Number(med.ptr),
    ptc: Number(med.ptc),
    mrp:
      med.mrp !== undefined && med.mrp !== "" && med.mrp !== null
        ? Number(med.mrp)
        : null,
    stock_status: med.stockStatus || "Available",
  }));

  const { data, error } = await supabase
    .from("medicines")
    .insert(rows)
    .select("*");

  if (error) throw error;
  return (data || []).map(mapMedicineRow);
}

export async function toggleMedicineStock(medId, currentStatus) {
  const nextBool = currentStatus !== "Available";

  if (isDjangoApiConfigured) {
    const updated = await djangoFetch(`/api/admin/medicines/${medId}/`, {
      method: "PATCH",
      auth: true,
      body: { in_stock: nextBool },
    });
    return mapDjangoMedicine(updated);
  }

  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
  const nextStatus = nextBool ? "Available" : "Out of Stock";

  const { data, error } = await supabase
    .from("medicines")
    .update({ stock_status: nextStatus })
    .eq("id", medId)
    .select("*")
    .single();

  if (error) throw error;
  return mapMedicineRow(data);
}

export async function updateMedicine(medId, patch) {
  if (isDjangoApiConfigured) {
    const body = {};
    if (patch.manufacturerName !== undefined)
      body.manufacturer_name = patch.manufacturerName.trim();
    if (patch.brandName !== undefined) body.brand_name = patch.brandName.trim();
    if (patch.genericName !== undefined)
      body.generic_drug_name = patch.genericName.trim();
    if (patch.batchNumber !== undefined)
      body.batch_number = patch.batchNumber.trim();
    if (patch.expiryDate !== undefined)
      body.expiry_date = patch.expiryDate ? patch.expiryDate.trim() : null;
    if (patch.category !== undefined) body.category = patch.category;
    if (patch.ptr !== undefined) body.ptr_price = Number(patch.ptr).toFixed(2);
    if (patch.ptc !== undefined) body.ptc_price = Number(patch.ptc).toFixed(2);
    if (patch.mrp !== undefined) {
      body.mrp_price =
        patch.mrp !== "" && patch.mrp !== null
          ? Number(patch.mrp).toFixed(2)
          : null;
    }
    if (patch.stockStatus !== undefined)
      body.in_stock = patch.stockStatus === "Available";

    const updated = await djangoFetch(`/api/admin/medicines/${medId}/`, {
      method: "PATCH",
      auth: true,
      body,
    });
    return mapDjangoMedicine(updated);
  }

  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");

  const cols = {};
  if (patch.manufacturerName !== undefined)
    cols.manufacturer_name = patch.manufacturerName.trim();
  if (patch.brandName !== undefined) cols.brand_name = patch.brandName.trim();
  if (patch.genericName !== undefined)
    cols.generic_name = patch.genericName.trim();
  if (patch.batchNumber !== undefined)
    cols.batch_number = patch.batchNumber.trim();
  if (patch.expiryDate !== undefined)
    cols.expiry_date = patch.expiryDate ? patch.expiryDate.trim() : null;
  if (patch.category !== undefined) cols.category = patch.category;
  if (patch.ptr !== undefined) cols.ptr = Number(patch.ptr);
  if (patch.ptc !== undefined) cols.ptc = Number(patch.ptc);
  if (patch.mrp !== undefined) {
    cols.mrp =
      patch.mrp !== "" && patch.mrp !== null ? Number(patch.mrp) : null;
  }
  if (patch.stockStatus !== undefined) cols.stock_status = patch.stockStatus;

  const { data, error } = await supabase
    .from("medicines")
    .update(cols)
    .eq("id", medId)
    .select("*")
    .single();

  if (error) throw error;
  return mapMedicineRow(data);
}

export async function deleteMedicine(medId) {
  if (isDjangoApiConfigured) {
    await djangoFetch(`/api/admin/medicines/${medId}/`, {
      method: "DELETE",
      auth: true,
    });
    return;
  }

  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
  const { error } = await supabase.from("medicines").delete().eq("id", medId);
  if (error) throw error;
}

export async function submitPrescriptionRequest({
  storeId,
  phone,
  note,
  file,
}) {
  if (!isSupabaseConfigured) {
    return { demoSaved: true };
  }

  let fileUrl = "";
  let fileName = file?.name || "";

  if (file) {
    const ext = (file.name.split(".").pop() || "bin").toLowerCase();
    const path = `prescriptions/${storeId}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from("pharmacy-assets")
      .upload(path, file);

    if (!uploadErr) {
      const { data } = supabase.storage
        .from("pharmacy-assets")
        .getPublicUrl(path);
      fileUrl = data.publicUrl;
    }
  }

  const { error } = await supabase.from("prescription_requests").insert({
    store_id: storeId,
    patient_phone: phone.trim(),
    note: note.trim(),
    file_name: fileName,
    file_url: fileUrl,
  });

  if (error) throw error;
  return { demoSaved: false };
}

export async function submitStoreOrder({
  storeId,
  customerPhone,
  items,
  totalPtc,
}) {
  if (!isSupabaseConfigured) {
    return { demoSaved: true };
  }

  const { error } = await supabase.from("store_orders").insert({
    store_id: storeId,
    customer_phone: (customerPhone || "").trim(),
    items: items.map((i) => ({
      id: i.id,
      brandName: i.brandName,
      genericName: i.genericName,
      ptc: i.ptc,
      qty: i.qty,
    })),
    total_ptc: Number(totalPtc),
  });

  if (error) throw error;
  return { demoSaved: false };
}

export async function fetchStoreInbox(storeId) {
  if (!isSupabaseConfigured) {
    return { prescriptions: [], orders: [] };
  }

  const [rxRes, ordRes] = await Promise.all([
    supabase
      .from("prescription_requests")
      .select("*")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("store_orders")
      .select("*")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (rxRes.error) throw rxRes.error;
  if (ordRes.error) throw ordRes.error;

  return {
    prescriptions: rxRes.data || [],
    orders: ordRes.data || [],
  };
}

export async function updatePrescriptionStatus(id, status) {
  const { error } = await supabase
    .from("prescription_requests")
    .update({ status })
    .eq("id", id);
  if (error) throw error;
}

export async function updateOrderStatus(id, status) {
  const { error } = await supabase
    .from("store_orders")
    .update({ status })
    .eq("id", id);
  if (error) throw error;
}

const ORDERING_MAP = {
  brandName: "brand_name",
  manufacturerName: "manufacturer_name",
  genericName: "generic_drug_name",
  batchNumber: "batch_number",
  expiryDate: "expiry_date",
  ptr: "ptr_price",
  ptc: "ptc_price",
  mrp: "mrp_price",
};

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(val) {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function downloadPublicStoreMedicines({
  slug,
  exportType = "csv",
  search = "",
  manufacturer = "All Manufacturers",
  category = "All Medicines",
  stockFilter = "all",
  sortField = "brandName",
  sortOrder = "asc",
  medicines = [],
}) {
  const fmt = exportType === "xlsx" ? "xlsx" : "csv";
  const safeSlug = normalizeSlug(slug) || "store";

  if (isDjangoApiConfigured && slug) {
    const params = new URLSearchParams({ export: fmt });
    if (search.trim()) params.set("search", search.trim());
    if (manufacturer && manufacturer !== "All Manufacturers") {
      params.set("manufacturer", manufacturer);
    }
    if (category && category !== "All Medicines") {
      params.set("category", category);
    }
    if (stockFilter === "in_stock") {
      params.set("in_stock", "true");
    }
    const apiOrderField = ORDERING_MAP[sortField] || "brand_name";
    params.set("ordering", sortOrder === "desc" ? `-${apiOrderField}` : apiOrderField);

    const endpoint = `${djangoApiBaseUrl}/api/public/store/${encodeURIComponent(
      slug
    )}/medicines/export/?${params.toString()}`;

    const resp = await fetch(endpoint);
    if (!resp.ok) {
      throw new Error(`Export failed (${resp.status})`);
    }
    const blob = await resp.blob();
    triggerBlobDownload(blob, `${safeSlug}_medicine_stock.${fmt}`);
    return;
  }

  // Fallback client-side export when running offline / demo mode
  const headers = [
    "S.No.",
    "Brand Name",
    "Company / Manufacturer",
    "Generic / Salt",
    "Batch No.",
    "Expiry Date",
    "MRP (INR)",
    "PTR (INR)",
    "PTC (INR)",
    "Category",
    "Stock Status",
  ];
  const csvLines = [
    headers.map(escapeCsvCell).join(","),
    ...medicines.map((med, i) =>
      [
        i + 1,
        med.brandName,
        med.manufacturerName,
        med.genericName,
        med.batchNumber || "",
        med.expiryDate || "",
        med.mrp ?? "",
        med.ptr ?? "",
        med.ptc ?? "",
        med.category || "",
        med.stockStatus || "Available",
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];
  const blob = new Blob(["\ufeff" + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  triggerBlobDownload(blob, `${safeSlug}_medicine_stock.csv`);
}
