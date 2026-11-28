import React, { useState } from 'react';

interface HexawareBrandMarkProps {
  tone?: 'white' | 'blue' | 'midnight';
  showWordmark?: boolean;
  compact?: boolean;
}

/**
 * Renders the official uploaded Hexaware wordmark logo (/assets/aistudio/image_d7ebfa78.png)
 * in its true Hexaware Blue (#3C2CDA) on a crisp white clear-space surface so it remains
 * high-contrast against Midnight (#F7FAFF) headers, sidebars, and footers.
 */
export const HexawareBrandMark: React.FC<HexawareBrandMarkProps> = ({
  compact = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <span
      className={`inline-flex items-center justify-center bg-white rounded-md select-none shrink-0 shadow-[0_4px_12px_rgba(30,64,140,0.14)] border border-[#CBD0E5]/80 ${
        compact ? 'px-2.5 py-1.5 min-w-[98px]' : 'px-3 py-2 min-w-[116px]'
      }`}
    >
      {!imgFailed ? (
        <img
          src="/assets/aistudio/image_d7ebfa78.png"
          alt="Hexaware"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={
            compact
              ? 'h-[15px] w-auto object-contain'
              : 'h-[18px] w-auto object-contain'
          }
        />
      ) : (
        <span className="font-bold tracking-[0.12em] text-[13px] text-[#3C2CDA] uppercase">
          HEXAWARE
        </span>
      )}
    </span>
  );
};
