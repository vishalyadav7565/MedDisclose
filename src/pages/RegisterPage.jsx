import React, { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  FileCheck2,
  Loader2,
  MailCheck,
  MapPin,
  Shield,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  checkSlugAvailable,
  createStoreProfile,
  normalizeSlug,
  registerPharmacyWithDjango,
  sendRegistrationEmailOtp,
  verifyRegistrationEmailOtp,
} from "../services/pharmacyService";
import { lookupIndianPincode } from "../services/pincodeService";
import {
  DEFAULT_PLATFORM_PRICING,
  fetchPublicPricing,
} from "../services/platformAdminService";

const PENDING_STORE_STORAGE_KEY = "upfsda_pending_store_onboarding";

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectedPlan = searchParams.get("plan");
  const offerCode = (searchParams.get("offer") || "").trim();
  const {
    user,
    loading,
    authMode,
    isConfigured,
    signUp,
    setDjangoSession,
  } = useAuth();

  // 1. Account & Email OTP State
  const [email, setEmail] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpMessage, setOtpMessage] = useState("");
  const [otpError, setOtpError] = useState("");
  const [devOtpHint, setDevOtpHint] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // 2. Pharmacy & License Certificate State
  const [pharmacyName, setPharmacyName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [pharmacyTypeCode, setPharmacyTypeCode] = useState(
    selectedPlan === "hospital" ? "HOSPITAL" : "RETAIL"
  );
  const [hospitalName, setHospitalName] = useState("");
  const [planType, setPlanType] = useState(
    selectedPlan === "hospital" || selectedPlan === "managed"
      ? "HOSPITAL_ANNUAL"
      : selectedPlan === "retail" || selectedPlan === "self"
      ? "RETAIL_ANNUAL"
      : "TRIAL"
  );
  const [drugLicenseNumber, setDrugLicenseNumber] = useState("");
  const [secondDrugLicenseNumber, setSecondDrugLicenseNumber] = useState("");
  const [licenseHolderName, setLicenseHolderName] = useState("");
  const [pincode, setPincode] = useState("");
  const [district, setDistrict] = useState("");
  const [stateName, setStateName] = useState("");
  const [pinLookupLoading, setPinLookupLoading] = useState(false);
  const [pinLookupNote, setPinLookupNote] = useState("");
  const [pinLookupError, setPinLookupError] = useState("");
  const [phone, setPhone] = useState("");
  const [premisesAddress, setPremisesAddress] = useState("");
  const [timings, setTimings] = useState("Open Daily: 08:00 AM – 11:00 PM");
  const [licenseDocumentFile, setLicenseDocumentFile] = useState(null);
  const [licenseDocumentPreview, setLicenseDocumentPreview] = useState("");
  const [storeLogoFile, setStoreLogoFile] = useState(null);
  const [storeLogoPreview, setStoreLogoPreview] = useState("");
  const [hospitalLogoFile, setHospitalLogoFile] = useState(null);
  const [hospitalLogoPreview, setHospitalLogoPreview] = useState("");

  // 3. Pharmacist, Photo & Certificate State
  const [pharmacistName, setPharmacistName] = useState("");
  const [pharmacistRegNo, setPharmacistRegNo] = useState("");
  const [pharmacistQualification, setPharmacistQualification] = useState(
    "UP State Pharmacy Council"
  );
  const [pharmacistPhotoFile, setPharmacistPhotoFile] = useState(null);
  const [pharmacistPhotoPreview, setPharmacistPhotoPreview] = useState("");
  const [pharmacistCertificateFile, setPharmacistCertificateFile] =
    useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [emailConfirmSent, setEmailConfirmSent] = useState(false);
  const [pricing, setPricing] = useState(DEFAULT_PLATFORM_PRICING);

  useEffect(() => {
    let active = true;
    fetchPublicPricing().then((cfg) => {
      if (active && cfg) setPricing(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!licenseDocumentFile || !licenseDocumentFile.type?.startsWith("image/")) {
      setLicenseDocumentPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(licenseDocumentFile);
    setLicenseDocumentPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [licenseDocumentFile]);

  useEffect(() => {
    if (!storeLogoFile || !storeLogoFile.type?.startsWith("image/")) {
      setStoreLogoPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(storeLogoFile);
    setStoreLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [storeLogoFile]);

  useEffect(() => {
    if (!hospitalLogoFile || !hospitalLogoFile.type?.startsWith("image/")) {
      setHospitalLogoPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(hospitalLogoFile);
    setHospitalLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [hospitalLogoFile]);

  useEffect(() => {
    if (otpCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  useEffect(() => {
    if (!pharmacistPhotoFile) {
      setPharmacistPhotoPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(pharmacistPhotoFile);
    setPharmacistPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pharmacistPhotoFile]);

  useEffect(() => {
    const cleanPin = pincode.replace(/\D/g, "");
    if (cleanPin.length !== 6) {
      setPinLookupLoading(false);
      setPinLookupNote("");
      setPinLookupError("");
      return undefined;
    }

    let cancelled = false;
    setPinLookupLoading(true);
    setPinLookupError("");
    setPinLookupNote("");

    lookupIndianPincode(cleanPin)
      .then((result) => {
        if (cancelled) return;
        if (result) {
          if (result.district) setDistrict(result.district);
          if (result.state) setStateName(result.state);
          const areaPrefix = result.area ? `${result.area}, ` : "";
          setPinLookupNote(
            `Auto-filled: ${areaPrefix}${result.district}, ${result.state}`
          );
        } else {
          setPinLookupError(
            "PIN code not found automatically. Please enter District & State manually."
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setPinLookupError(
          err?.message ||
            "Could not auto-detect PIN code. Please enter District & State manually."
        );
      })
      .finally(() => {
        if (!cancelled) setPinLookupLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pincode]);

  if (!loading && user && !emailConfirmSent && !emailVerified) {
    return <Navigate to="/admin" replace />;
  }

  const handlePharmacyNameChange = (value) => {
    setPharmacyName(value);
    if (!slugTouched) {
      setSlug(normalizeSlug(value));
    }
  };

  const handleEmailChange = (val) => {
    setEmail(val);
    setOtpError("");
    if (emailVerified || otpSent) {
      setEmailVerified(false);
      setOtpSent(false);
      setOtpInput("");
      setOtpMessage("");
      setDevOtpHint("");
    }
  };

  const handleSendOtp = async () => {
    setError("");
    setOtpError("");
    setOtpMessage("");
    setDevOtpHint("");

    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      const msg = "Please enter a valid email address before requesting an OTP.";
      setOtpError(msg);
      setError(msg);
      return;
    }

    setOtpSending(true);
    try {
      const res = await sendRegistrationEmailOtp(trimmed);
      setOtpSent(true);
      setOtpCooldown(60);
      setOtpMessage(res?.detail || `6-digit OTP sent to ${trimmed}.`);
      if (res?.dev_otp) {
        setDevOtpHint(res.dev_otp);
      }
    } catch (err) {
      const msg = err?.message || "Could not send verification OTP.";
      setOtpError(msg);
      setError(msg);
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError("");
    setOtpError("");
    setOtpMessage("");

    if (!otpInput.trim() || otpInput.trim().length !== 6) {
      const msg = "Enter the 6-digit OTP sent to your email.";
      setOtpError(msg);
      setError(msg);
      return;
    }

    setOtpVerifying(true);
    try {
      await verifyRegistrationEmailOtp(email.trim(), otpInput.trim());
      setEmailVerified(true);
      setOtpMessage("Email verified successfully!");
      setDevOtpHint("");
    } catch (err) {
      const msg = err?.message || "Invalid or expired OTP.";
      setOtpError(msg);
      setError(msg);
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid owner email address.");
      return;
    }
    if (!emailVerified) {
      setError(
        "Email OTP verification is required. Please verify your email OTP first."
      );
      return;
    }
    if (!licenseDocumentFile) {
      setError("Please upload your Drug License Certificate (PDF or Image).");
      return;
    }
    if (!pharmacistPhotoFile) {
      setError("Please upload the Appointed Pharmacist's Photo (JPG or PNG).");
      return;
    }
    if (!pharmacistCertificateFile) {
      setError(
        "Please upload the Appointed Pharmacist Registration Certificate (PDF or Image)."
      );
      return;
    }

    const cleanSlug = normalizeSlug(slug);
    if (cleanSlug.length < 3) {
      setError("Store URL Slug must be at least 3 alphanumeric characters.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const available = await checkSlugAvailable(cleanSlug);
      if (!available) {
        setError(
          `Store URL slug "${cleanSlug}" is already taken. Please choose another.`
        );
        setSubmitting(false);
        return;
      }

      if (authMode === "django") {
        const authRes = await registerPharmacyWithDjango({
          email,
          emailOtp: otpInput,
          password,
          pharmacyName,
          slug: cleanSlug,
          pharmacyTypeCode,
          hospitalName,
          planType,
          drugLicenseNumber,
          secondDrugLicenseNumber,
          licenseHolderName,
          pincode,
          district,
          state: stateName,
          phone,
          premisesAddress,
          timings,
          pharmacistName,
          pharmacistRegNo,
          pharmacistQualification,
          licenseDocumentFile,
          storeLogoFile,
          hospitalLogoFile,
          pharmacistPhotoFile,
          pharmacistCertificateFile,
        });
        setDjangoSession(authRes);
        navigate("/admin?welcome=1", {
          replace: true,
          state: { welcomeEmailSent: Boolean(authRes?.welcome_email_sent) },
        });
        return;
      }

      const storePayload = {
        slug: cleanSlug,
        pharmacyName,
        pharmacyType:
          pharmacyTypeCode === "HOSPITAL"
            ? "Hospital / In-Patient Pharmacy"
            : "Retail Medical Store",
        hospitalName,
        drugLicenseNumber,
        secondDrugLicenseNumber,
        licenseHolderName,
        phone,
        email,
        premisesAddress,
        timings,
        pharmacistName,
        pharmacistRegNo,
        pharmacistQualification,
        licenseDocumentFile,
        storeLogoFile,
        hospitalLogoFile,
        pharmacistPhotoFile,
        pharmacistCertificateFile,
      };

      // If Supabase OTP already created a session for this user, create store directly
      if (user) {
        await createStoreProfile(user.id, storePayload);
        localStorage.removeItem(PENDING_STORE_STORAGE_KEY);
        navigate("/admin?welcome=1", { replace: true });
        return;
      }

      const authData = await signUp(email, password);
      if (authData?.session && authData?.user) {
        await createStoreProfile(authData.user.id, storePayload);
        localStorage.removeItem(PENDING_STORE_STORAGE_KEY);
        navigate("/admin?welcome=1", { replace: true });
      } else {
        localStorage.setItem(
          PENDING_STORE_STORAGE_KEY,
          JSON.stringify({
            ...storePayload,
            licenseDocumentFile: undefined,
            pharmacistPhotoFile: undefined,
            pharmacistCertificateFile: undefined,
          })
        );
        setEmailConfirmSent(true);
      }
    } catch (err) {
      setError(err?.message || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (emailConfirmSent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f6f5] p-4">
        <div className="w-full max-w-md rounded-3xl border border-emerald-200 bg-white p-7 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-3 text-xl font-extrabold text-slate-900">
            Verify Your Email to Finish Setup
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            We sent a confirmation link to{" "}
            <span className="font-bold text-slate-900">{email}</span>. After
            confirming your email, sign in to automatically activate{" "}
            <span className="font-mono font-bold text-teal-800">
              /{slug}/home
            </span>
            .
          </p>
          <Link
            to="/login"
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-teal-800"
          >
            Go to Store Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f3f6f5] px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-teal-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Portal Home</span>
        </Link>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="space-y-3 border-b border-slate-100 pb-4">
            <img
              src="/images/reconmart-logo.png"
              alt="ReconMart"
              className="h-9 w-auto object-contain"
            />
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
                <Shield className="h-5 w-5 text-emerald-100" />
              </span>
              <div>
                <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                  Register Pharmacy on ReconMart
                </h1>
                <p className="text-xs text-slate-500">
                  Pharmacist photo and Drug License certificates are required for
                  UPFSDA compliance
                </p>
              </div>
            </div>
          </div>

          {!isConfigured && (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-bold">Backend Setup Required</p>
              <p className="mt-0.5">
                Configure <code className="font-mono">VITE_API_BASE_URL</code>{" "}
                (Django) or Supabase keys in{" "}
                <code className="font-mono">.env</code> before registering
                stores.
              </p>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
              {error}
            </div>
          )}

          {offerCode && (
            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
              <span>
                Promotional Offer Applied:{" "}
                <span className="rounded bg-white px-2 py-0.5 font-mono font-extrabold text-emerald-800 ring-1 ring-emerald-300">
                  {offerCode}
                </span>
              </span>
              <span className="text-[11px] font-semibold text-emerald-700">
                Active Launch Benefit
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-7">
            {/* 1. Store Owner Account */}
            <fieldset className="space-y-4">
              <legend className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                1. Owner Email Verification &amp; Password
              </legend>

              <div className="space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Owner Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => handleEmailChange(e.target.value)}
                      placeholder="owner@pharmacy.in"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={otpSending || otpCooldown > 0 || emailVerified}
                    onClick={handleSendOtp}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-2xs hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {otpSending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <MailCheck className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {emailVerified
                        ? "Email Verified"
                        : otpCooldown > 0
                        ? `Resend (${otpCooldown}s)`
                        : otpSent
                        ? "Resend OTP"
                        : "Send Email OTP"}
                    </span>
                  </button>
                </div>

                {otpSent && !emailVerified && (
                  <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpInput}
                      onChange={(e) =>
                        setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                      placeholder="Enter 6-digit OTP *"
                      className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 font-mono text-sm font-bold tracking-widest text-slate-900 focus:border-emerald-600 focus:outline-none sm:w-52"
                    />
                    <button
                      type="button"
                      disabled={otpVerifying || otpInput.length !== 6}
                      onClick={handleVerifyOtp}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {otpVerifying && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      <span>Verify OTP</span>
                    </button>
                  </div>
                )}

                {otpError && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800">
                    {otpError}
                  </p>
                )}

                {otpMessage && (
                  <p className="text-xs font-semibold text-emerald-800">
                    {otpMessage}
                  </p>
                )}

                {devOtpHint && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-mono text-[11px] font-bold text-amber-900">
                    Dev Console OTP: {devOtpHint}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Account Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Confirm Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
            </fieldset>

            {/* 2. Pharmacy & Drug License Certificate Upload */}
            <fieldset className="space-y-3 border-t border-slate-100 pt-5">
              <legend className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                2. Pharmacy &amp; Drug License Details
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Pharmacy / Hospital Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={pharmacyName}
                    onChange={(e) => handlePharmacyNameChange(e.target.value)}
                    placeholder="e.g. SHARMA MEDICAL STORE"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Permanent QR URL Slug * (/{slug || "YOURSTORE"}/home)
                  </label>
                  <input
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(normalizeSlug(e.target.value));
                    }}
                    placeholder="SHARMAMEDICALSTORE"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Drug License Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={drugLicenseNumber}
                    onChange={(e) => setDrugLicenseNumber(e.target.value)}
                    placeholder="UP-32-20B/21B-2026-1234"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Second Drug License Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={secondDrugLicenseNumber}
                    onChange={(e) => setSecondDrugLicenseNumber(e.target.value)}
                    placeholder="e.g. UP-32-20/21-2026-1234"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">
                    License Holder Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={licenseHolderName}
                    onChange={(e) => setLicenseHolderName(e.target.value)}
                    placeholder="Proprietor / Hospital Trust Name"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Pharmacy Category *
                  </label>
                  <select
                    value={pharmacyTypeCode}
                    onChange={(e) => setPharmacyTypeCode(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="RETAIL">Retail Medical Store</option>
                    <option value="HOSPITAL">
                      Hospital / In-Patient Pharmacy
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Subscription Plan
                  </label>
                  <select
                    value={planType}
                    onChange={(e) => setPlanType(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="TRIAL">Free Trial</option>
                    <option value="RETAIL_ANNUAL">
                      Self-Update Stock ₹
                      {new Intl.NumberFormat("en-IN").format(
                        Number(pricing.self_update_annual_price ?? 4999)
                      )}
                      /yr
                    </option>
                    <option value="HOSPITAL_ANNUAL">
                      Auto &amp; Managed ₹
                      {new Intl.NumberFormat("en-IN").format(
                        Number(pricing.managed_annual_price ?? 9999)
                      )}
                      /yr
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Hospital Name{" "}
                    {pharmacyTypeCode === "HOSPITAL"
                      ? "(Under which Medical Store operates) *"
                      : "(Optional — if Medical Store is inside / under a Hospital)"}
                  </label>
                  <input
                    type="text"
                    required={pharmacyTypeCode === "HOSPITAL"}
                    value={hospitalName}
                    onChange={(e) => setHospitalName(e.target.value)}
                    placeholder="e.g. Bhagwati Multispeciality Hospital"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* PIN Code -> Auto-fill District & State */}
              <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      PIN Code (6 Digits) *
                    </label>
                    <div className="relative mt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={6}
                        value={pincode}
                        onChange={(e) =>
                          setPincode(
                            e.target.value.replace(/\D/g, "").slice(0, 6)
                          )
                        }
                        placeholder="e.g. 226001"
                        className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-8 pl-3 font-mono text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                      {pinLookupLoading && (
                        <Loader2 className="absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 animate-spin text-emerald-700" />
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      District (Auto-filled) *
                    </label>
                    <input
                      type="text"
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="Auto-fills from PIN"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      State (Auto-filled) *
                    </label>
                    <input
                      type="text"
                      required
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Auto-fills from PIN"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                {pinLookupNote && (
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    <span>{pinLookupNote}</span>
                  </p>
                )}
                {pinLookupError && (
                  <p className="text-[11px] font-semibold text-amber-800">
                    {pinLookupError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Contact Phone *
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Opening Hours
                  </label>
                  <input
                    type="text"
                    value={timings}
                    onChange={(e) => setTimings(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Complete Premises Address *
                </label>
                <input
                  type="text"
                  required
                  value={premisesAddress}
                  onChange={(e) => setPremisesAddress(e.target.value)}
                  placeholder="Shop No., Market Complex, Road / Landmark"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {/* Required Drug License Certificate Upload */}
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Drug License Certificate Upload (Form 20B / 21B — PDF / Image) *
                </label>
                {licenseDocumentFile ? (
                  <div className="mt-1.5 space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {licenseDocumentPreview ? (
                          <img
                            src={licenseDocumentPreview}
                            alt="Drug license preview"
                            className="h-12 w-12 shrink-0 rounded-lg border border-emerald-300 bg-white object-cover"
                          />
                        ) : (
                          <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-700" />
                        )}
                        <div className="min-w-0">
                          <span className="block truncate font-bold text-emerald-950">
                            {licenseDocumentFile.name}
                          </span>
                          <span className="text-[11px] text-emerald-700">
                            ({Math.max(1, Math.round(licenseDocumentFile.size / 1024))} KB)
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLicenseDocumentFile(null)}
                        className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-rose-600"
                        aria-label="Remove drug license certificate"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="mt-1.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/40 px-4 py-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50">
                    <span className="flex items-center gap-2">
                      <Upload className="h-4 w-4 text-emerald-700" />
                      <span>Upload Drug License Certificate (PDF, JPG, PNG)</span>
                    </span>
                    <span className="rounded-lg bg-white px-3 py-1 font-bold text-emerald-800 shadow-2xs">
                      Choose File
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) =>
                        setLicenseDocumentFile(e.target.files?.[0] || null)
                      }
                    />
                  </label>
                )}
              </div>

              {/* Optional Medical Store & Hospital Logos */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Medical Store Logo (Optional — JPG / PNG)
                  </label>
                  <div className="mt-2 flex items-center gap-3">
                    {storeLogoPreview ? (
                      <img
                        src={storeLogoPreview}
                        alt="Store logo preview"
                        className="h-12 w-12 shrink-0 rounded-xl border border-emerald-300 bg-white object-contain p-0.5"
                      />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                        <Building2 className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white hover:bg-teal-800">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{storeLogoFile ? "Change Logo" : "Upload Logo"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              setStoreLogoFile(e.target.files?.[0] || null)
                            }
                          />
                        </label>
                        {storeLogoFile && (
                          <button
                            type="button"
                            onClick={() => setStoreLogoFile(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        {storeLogoFile ? storeLogoFile.name : "Shown on your store & QR poster"}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Hospital Logo (Optional — JPG / PNG)
                  </label>
                  <div className="mt-2 flex items-center gap-3">
                    {hospitalLogoPreview ? (
                      <img
                        src={hospitalLogoPreview}
                        alt="Hospital logo preview"
                        className="h-12 w-12 shrink-0 rounded-xl border border-teal-300 bg-white object-contain p-0.5"
                      />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                        <Building2 className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white hover:bg-teal-800">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{hospitalLogoFile ? "Change Logo" : "Upload Logo"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              setHospitalLogoFile(e.target.files?.[0] || null)
                            }
                          />
                        </label>
                        {hospitalLogoFile && (
                          <button
                            type="button"
                            onClick={() => setHospitalLogoFile(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        {hospitalLogoFile ? hospitalLogoFile.name : "Shown if attached to a hospital"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </fieldset>

            {/* 3. Appointed Pharmacist Photo & Certificate */}
            <fieldset className="space-y-4 border-t border-slate-100 pt-5">
              <legend className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                3. Appointed Pharmacist Photo &amp; Registration Certificate
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Pharmacist Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={pharmacistName}
                    onChange={(e) => setPharmacistName(e.target.value)}
                    placeholder="e.g. Rajesh Verma, B.Pharm"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    UPPC Registration No. *
                  </label>
                  <input
                    type="text"
                    required
                    value={pharmacistRegNo}
                    onChange={(e) => setPharmacistRegNo(e.target.value)}
                    placeholder="UPPC/2026/001234"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Pharmacy Council Name
                  </label>
                  <input
                    type="text"
                    value={pharmacistQualification}
                    onChange={(e) => setPharmacistQualification(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Pharmacist Photo Upload with Live Thumbnail Preview */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Pharmacist Passport Photo (JPG / PNG) *
                  </label>
                  <div className="mt-2 flex items-center gap-3">
                    {pharmacistPhotoPreview ? (
                      <img
                        src={pharmacistPhotoPreview}
                        alt="Pharmacist preview"
                        className="h-14 w-14 shrink-0 rounded-xl border-2 border-emerald-400 object-cover"
                      />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                        <Camera className="h-5 w-5" />
                      </span>
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800">
                          <Upload className="h-3.5 w-3.5" />
                          <span>
                            {pharmacistPhotoFile ? "Change Photo" : "Upload Photo"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              setPharmacistPhotoFile(e.target.files?.[0] || null)
                            }
                          />
                        </label>
                        {pharmacistPhotoFile && (
                          <button
                            type="button"
                            onClick={() => setPharmacistPhotoFile(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        {pharmacistPhotoFile
                          ? pharmacistPhotoFile.name
                          : "Displayed on your public QR portal"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Pharmacist Council Certificate Upload */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Pharmacist Registration Certificate (PDF / Image) *
                  </label>
                  <div className="mt-2">
                    {pharmacistCertificateFile ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs">
                        <span className="truncate font-bold text-emerald-950">
                          {pharmacistCertificateFile.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPharmacistCertificateFile(null)}
                          className="rounded p-0.5 text-slate-500 hover:text-rose-600"
                          aria-label="Remove pharmacist certificate"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-400 bg-white px-3 py-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50">
                        <span className="flex items-center gap-1.5 truncate">
                          <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-700" />
                          <span className="truncate">
                            Upload Council Certificate
                          </span>
                        </span>
                        <span className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                          Browse
                        </span>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) =>
                            setPharmacistCertificateFile(
                              e.target.files?.[0] || null
                            )
                          }
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            </fieldset>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-5 sm:flex-row">
              <p className="text-xs text-slate-600">
                Already registered?{" "}
                <Link
                  to="/login"
                  className="font-bold text-emerald-700 hover:underline"
                >
                  Sign in here
                </Link>
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60 sm:w-auto"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                <span>Create Store &amp; Open Admin</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
