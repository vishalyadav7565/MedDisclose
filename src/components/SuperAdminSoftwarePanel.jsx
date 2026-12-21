import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  HardDriveDownload,
  Link2,
  Loader2,
  Monitor,
  Smartphone,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import {
  deletePlatformSoftwareRelease,
  fetchPlatformSoftwareReleases,
  updatePlatformSoftwareRelease,
  uploadPlatformSoftwareRelease,
} from "../services/platformAdminService";
import { formatTimestampIST } from "../data/sampleData";

const PLATFORM_LABELS = {
  WINDOWS_DESKTOP: "Windows Desktop POS (Electron)",
  ANDROID_MOBILE: "Android Companion App (.apk)",
  MAC_LINUX: "macOS / Linux Desktop",
};

export function SuperAdminSoftwarePanel() {
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [softwareName, setSoftwareName] = useState(
    "ReconMart Pharmacy POS Software"
  );
  const [version, setVersion] = useState("1.0.0");
  const [platform, setPlatform] = useState("WINDOWS_DESKTOP");
  const [description, setDescription] = useState(
    "Smart Offline-First Pharmacy Billing & Inventory Software (Electron Desktop + Companion App)."
  );
  const [releaseNotes, setReleaseNotes] = useState("");
  const [installerFile, setInstallerFile] = useState(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [isLatest, setIsLatest] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const loadReleases = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchPlatformSoftwareReleases();
      setReleases(list);
    } catch (err) {
      setError(err?.message || "Could not load software releases.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReleases();
  }, [loadReleases]);

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    if (!installerFile && !externalUrl.trim()) {
      setError(
        "Please select an Electron installer file (.exe, .msi, .zip, .dmg, .AppImage, .apk) or paste a direct download URL."
      );
      return;
    }

    const fd = new FormData();
    fd.append("software_name", softwareName.trim() || "ReconMart Pharmacy POS Software");
    fd.append("version", version.trim() || "1.0.0");
    fd.append("platform", platform);
    fd.append("description", description.trim());
    fd.append("release_notes", releaseNotes.trim());
    fd.append("is_latest", isLatest ? "true" : "false");
    fd.append("is_active", isActive ? "true" : "false");
    if (externalUrl.trim()) {
      fd.append("external_download_url", externalUrl.trim());
    }
    if (installerFile) {
      fd.append("installer_file", installerFile);
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      const created = await uploadPlatformSoftwareRelease(fd, (pct) =>
        setUploadProgress(pct)
      );
      setInstallerFile(null);
      setExternalUrl("");
      setReleaseNotes("");
      setSuccessMsg(
        `Published ${created.software_name} v${created.version} (${
          created.file_name || "External Link"
        }). Download button is now live on the ReconMart homepage!`
      );
      await loadReleases();
    } catch (err) {
      setError(err?.message || "Failed to upload software release.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleToggleActive = async (rel) => {
    setBusyId(rel.id);
    setError("");
    try {
      const updated = await updatePlatformSoftwareRelease(rel.id, {
        is_active: !rel.is_active,
      });
      setReleases((prev) =>
        prev.map((item) => (item.id === rel.id ? updated : item))
      );
    } catch (err) {
      setError(err?.message || "Failed to update release status.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSetLatest = async (rel) => {
    setBusyId(rel.id);
    setError("");
    try {
      await updatePlatformSoftwareRelease(rel.id, { is_latest: true });
      await loadReleases();
    } catch (err) {
      setError(err?.message || "Failed to mark release as latest.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (rel) => {
    setBusyId(rel.id);
    setError("");
    try {
      await deletePlatformSoftwareRelease(rel.id);
      setReleases((prev) => prev.filter((item) => item.id !== rel.id));
      setSuccessMsg(`Deleted ${rel.software_name} v${rel.version}.`);
    } catch (err) {
      setError(err?.message || "Failed to delete release.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyDownloadUrl = async (rel) => {
    if (!rel.download_url) return;
    try {
      await navigator.clipboard.writeText(rel.download_url);
      setCopiedId(rel.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Upload New Electron / Desktop / APK Release */}
      <form
        onSubmit={handleUploadSubmit}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5 sm:p-6"
      >
        <div className="border-b border-slate-100 pb-4">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-900">
            <HardDriveDownload className="h-3.5 w-3.5 text-emerald-700" />
            <span>Electron Desktop &amp; Mobile Releases</span>
          </div>
          <h2 className="mt-2 text-sm font-extrabold text-slate-900 sm:text-base">
            Upload Pharmacy Software Installer (.exe / .zip / .apk)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Active &ldquo;Latest&rdquo; releases automatically appear with a Download button in the Pharmacy Software section on the ReconMart homepage.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700">
              Software Name *
            </label>
            <input
              type="text"
              required
              value={softwareName}
              onChange={(e) => setSoftwareName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-bold text-slate-700">
                Platform / Type *
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                <option value="WINDOWS_DESKTOP">
                  Windows Electron (.exe / .msi / .zip)
                </option>
                <option value="ANDROID_MOBILE">
                  Android Companion (.apk)
                </option>
                <option value="MAC_LINUX">
                  macOS / Linux (.dmg / .AppImage)
                </option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700">
                Version *
              </label>
              <input
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="1.0.0"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700">
              Upload Electron Installer File (.exe, .msi, .zip, .dmg, .AppImage, .apk)
            </label>
            <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 px-4 py-5 text-center transition hover:bg-emerald-50">
              <Upload className="h-6 w-6 text-emerald-700" />
              <span className="font-extrabold text-slate-800">
                {installerFile
                  ? `${installerFile.name} (${(
                      installerFile.size /
                      (1024 * 1024)
                    ).toFixed(1)} MB)`
                  : "Click to choose Electron setup file (.exe / .zip / .apk)"}
              </span>
              <span className="text-[11px] text-slate-500">
                Files &gt;20 MB upload automatically in 5 MB chunks stored persistently in PostgreSQL so installers survive Railway redeploys (or paste a GitHub Release URL below).
              </span>
              <input
                type="file"
                accept=".exe,.msi,.zip,.dmg,.AppImage,.deb,.rpm,.tar.gz,.apk,.aab,.7z,.rar"
                onChange={(e) => setInstallerFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="flex items-center gap-1.5 font-bold text-slate-700">
              <Link2 className="h-3.5 w-3.5 text-slate-500" />
              <span>Or Direct External Download URL (Optional / Backup)</span>
            </label>
            <input
              type="url"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://github.com/.../releases/download/v1.0/ReconMart-Setup.exe"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700">
              Short Description / Release Notes
            </label>
            <textarea
              rows={2}
              value={releaseNotes}
              onChange={(e) => setReleaseNotes(e.target.value)}
              placeholder="What's new in this build (offline billing, barcode scanner improvements, GST update)..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
              <input
                type="checkbox"
                checked={isLatest}
                onChange={(e) => setIsLatest(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              <span>Publish as Latest Download on Homepage</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              <span>Active (Public Download Enabled)</span>
            </label>
          </div>
        </div>

        {uploading && (
          <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
            <div className="flex justify-between font-bold text-emerald-900">
              <span>Uploading installer to ReconMart...</span>
              <span className="font-mono">{uploadProgress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-200">
              <div
                className="h-full bg-emerald-700 transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          <span>
            {uploading
              ? `Uploading (${uploadProgress}%)...`
              : "Upload & Publish Software"}
          </span>
        </button>
      </form>

      {/* Right: Hosted Software Releases List */}
      <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 sm:text-base">
              Hosted Software Releases ({releases.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Manage Electron desktop setups and Android APK builds hosted on ReconMart.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
          </div>
        ) : releases.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No Electron or APK software installers uploaded yet. Upload your first build on the left to enable direct downloads on the homepage.
          </div>
        ) : (
          <div className="space-y-3">
            {releases.map((rel) => {
              const isBusy = busyId === rel.id;
              const PlatformIcon =
                rel.platform === "ANDROID_MOBILE" ? Smartphone : Monitor;
              return (
                <div
                  key={rel.id}
                  className={`rounded-2xl border p-4 text-xs ${
                    rel.is_active
                      ? "border-slate-200 bg-slate-50/70"
                      : "border-slate-200 bg-slate-100/80 opacity-75"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                        <PlatformIcon className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-900">
                            {rel.software_name}
                          </span>
                          <span className="rounded-full bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                            v{rel.version}
                          </span>
                          {rel.is_latest && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                              <Star className="h-3 w-3 fill-emerald-700 text-emerald-700" />
                              <span>Latest</span>
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              rel.is_active
                                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {rel.is_active ? "Public" : "Hidden"}
                          </span>
                          {rel.file_available_on_server === false && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-800">
                              File missing on server — Delete &amp; Re-upload
                            </span>
                          )}
                        </div>

                        <p className="mt-0.5 font-semibold text-teal-800">
                          {PLATFORM_LABELS[rel.platform] || rel.platform_label}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-slate-600">
                          {rel.file_name || "External Link"}
                          {rel.file_size_display ? ` • ${rel.file_size_display}` : ""}
                          {` • ${rel.download_count || 0} download(s)`}
                          {` • ${formatTimestampIST(new Date(rel.created_at))}`}
                        </p>
                        {rel.release_notes && (
                          <p className="mt-1.5 text-slate-600">
                            {rel.release_notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {rel.download_url && (
                        <>
                          <a
                            href={rel.download_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800"
                          >
                            <Download className="h-3 w-3" />
                            <span>Download</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyDownloadUrl(rel)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Copy className="h-3 w-3" />
                            <span>
                              {copiedId === rel.id ? "Copied" : "Copy Link"}
                            </span>
                          </button>
                        </>
                      )}

                      {!rel.is_latest && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetLatest(rel)}
                          className="rounded-xl border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                        >
                          Set Latest
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(rel)}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                      >
                        {rel.is_active ? "Hide" : "Publish"}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(rel)}
                        className="rounded-xl border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Delete release"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
