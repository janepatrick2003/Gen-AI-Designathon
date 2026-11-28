import React from 'react';
import { RefreshCw } from 'lucide-react';

export const APP_NAME = 'BackOnTrack';
export const APP_TAGLINE = 'Disruption happens. We keep you moving.';

interface BackOnTrackLogoProps {
  size?: 'sm' | 'md';
  showTagline?: boolean;
}

/** BackOnTrack wordmark: icon badge + two-tone name, with optional tagline beneath. */
export const BackOnTrackLogo: React.FC<BackOnTrackLogoProps> = ({ size = 'md', showTagline = false }) => {
  const badge = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  const icon = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const name = size === 'sm' ? 'text-[15px]' : 'text-lg';

  return (
    <span className="inline-flex items-center gap-2 select-none shrink-0" aria-label={APP_NAME}>
      <span
        className={`${badge} rounded-lg gloss-primary flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <RefreshCw className={`${icon} text-white`} strokeWidth={2.5} />
      </span>
      <span className="flex flex-col leading-none">
        <span className={`${name} font-bold tracking-tight text-slate-50`}>
          Back<span className="text-[#1D86FF]">On</span>Track
        </span>
        {showTagline && (
          <span className="mt-1 text-[10px] font-medium text-slate-500 whitespace-nowrap">
            {APP_TAGLINE}
          </span>
        )}
      </span>
    </span>
  );
};
