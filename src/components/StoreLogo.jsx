import React from "react";

export function StoreLogo({ storeName }) {
  return (
    <div
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-2 text-white shadow-sm ring-2 ring-teal-100"
      aria-label={`${storeName} logo`}
    >
      <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
        <rect
          x="16.5"
          y="6"
          width="7"
          height="28"
          rx="3"
          fill="#ffffff"
        />
        <rect
          x="6"
          y="16.5"
          width="28"
          height="7"
          rx="3"
          fill="#ffffff"
        />
        <circle cx="20" cy="20" r="3" fill="#0f766e" />
      </svg>
    </div>
  );
}
