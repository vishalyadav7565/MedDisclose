import React, { useEffect, useState } from "react";

const SIZE_CLASSES = {
  xs: "h-6 w-6 rounded-lg",
  sm: "h-9 w-9 rounded-xl",
  md: "h-12 w-12 rounded-2xl",
  lg: "h-14 w-14 rounded-2xl",
};

export function StoreLogo({
  storeName,
  logoUrl = "",
  variant = "store",
  size = "md",
  className = "",
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const padClass = size === "xs" ? "p-1" : size === "sm" ? "p-1.5" : "p-2";

  if (logoUrl && !imgFailed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center overflow-hidden border border-emerald-200 bg-white shadow-xs ring-2 ring-teal-100 ${sizeClass} ${className}`}
        aria-label={`${storeName} logo`}
      >
        <img
          src={logoUrl}
          alt={`${storeName} logo`}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center bg-gradient-to-br from-teal-600 to-emerald-700 text-white shadow-sm ring-2 ring-teal-100 ${sizeClass} ${padClass} ${className}`}
      aria-label={`${storeName} logo`}
    >
      {variant === "hospital" ? (
        <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
          <rect x="8" y="8" width="24" height="24" rx="5" fill="#ffffff" fillOpacity="0.18" />
          <rect x="17" y="11" width="6" height="18" rx="2" fill="#ffffff" />
          <rect x="11" y="17" width="18" height="6" rx="2" fill="#ffffff" />
        </svg>
      ) : (
        <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
          <rect x="16.5" y="6" width="7" height="28" rx="3" fill="#ffffff" />
          <rect x="6" y="16.5" width="28" height="7" rx="3" fill="#ffffff" />
          <circle cx="20" cy="20" r="3" fill="#0f766e" />
        </svg>
      )}
    </div>
  );
}
