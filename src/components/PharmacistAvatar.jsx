import React, { useEffect, useState } from "react";

export function PharmacistAvatar({ name, photoUrl }) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  if (photoUrl && !imgFailed) {
    return (
      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-emerald-200 bg-emerald-50 shadow-xs">
        <img
          src={photoUrl}
          alt={`Photo of ${name}`}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-100 shadow-xs"
      role="img"
      aria-label={`Photo of ${name}`}
    >
      <svg
        viewBox="0 0 80 80"
        className="h-full w-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="80" height="80" fill="#ecfdf5" />
        {/* White lab coat shoulders */}
        <path
          d="M14 80 C14 58, 26 52, 40 52 C54 52, 66 58, 66 80 Z"
          fill="#ffffff"
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />
        {/* Shirt & collar */}
        <path d="M33 52 L40 66 L47 52 Z" fill="#0f766e" />
        <path
          d="M32 52 L36 62 L30 60 Z"
          fill="#f8fafc"
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        <path
          d="M48 52 L44 62 L50 60 Z"
          fill="#f8fafc"
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        {/* Neck */}
        <rect x="35" y="42" width="10" height="12" rx="4" fill="#d49b72" />
        {/* Head */}
        <ellipse cx="40" cy="31" rx="13" ry="15" fill="#e0ab82" />
        {/* Hair */}
        <path
          d="M27 29 C27 17, 34 13, 41 13 C49 13, 53 19, 53 29 C51 22, 46 20, 40 20 C34 20, 29 22, 27 29 Z"
          fill="#1e293b"
        />
        {/* Glasses */}
        <rect
          x="30"
          y="27"
          width="8.5"
          height="6"
          rx="1.8"
          fill="none"
          stroke="#334155"
          strokeWidth="1.4"
        />
        <rect
          x="41.5"
          y="27"
          width="8.5"
          height="6"
          rx="1.8"
          fill="none"
          stroke="#334155"
          strokeWidth="1.4"
        />
        <line
          x1="38.5"
          y1="29.5"
          x2="41.5"
          y2="29.5"
          stroke="#334155"
          strokeWidth="1.4"
        />
        {/* Eyes */}
        <circle cx="34.2" cy="30" r="1.2" fill="#0f172a" />
        <circle cx="45.8" cy="30" r="1.2" fill="#0f172a" />
        {/* Smile */}
        <path
          d="M36 37.5 Q40 40.5 44 37.5"
          fill="none"
          stroke="#7c2d12"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* ID Badge on coat */}
        <rect x="48" y="62" width="10" height="7" rx="1.2" fill="#e2e8f0" />
        <rect x="49.5" y="63.5" width="7" height="1.8" fill="#0284c7" />
      </svg>
    </div>
  );
}
