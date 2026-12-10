import React from 'react';

interface VortexxLogoProps {
  compact?: boolean;
}

export const VortexxLogo: React.FC<VortexxLogoProps> = ({ compact = false }) => {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width={compact ? 26 : 30}
        height={compact ? 26 : 30}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="18" cy="18" r="16" fill="#0B1F4D" stroke="#DC2626" strokeWidth="1.2" />
        <circle
          cx="18"
          cy="18"
          r="11.5"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeDasharray="50 18"
          strokeLinecap="round"
        />
        <circle
          cx="18"
          cy="18"
          r="7"
          stroke="#EF4444"
          strokeWidth="2.2"
          strokeDasharray="28 14"
          strokeLinecap="round"
        />
        <circle cx="18" cy="18" r="3" fill="#FFFFFF" />
        <circle cx="18" cy="18" r="1.4" fill="#DC2626" />
      </svg>
      <span className="font-display text-lg sm:text-xl font-extrabold italic tracking-tight text-[#0B1F4D]">
        VORTEXX <span className="text-[#DC2626]">DROP</span>
      </span>
    </span>
  );
};
