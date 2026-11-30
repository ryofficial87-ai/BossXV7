import {useState} from 'react';

export const BOSSX_LOGO_URL =
  'https://i.ibb.co/qYBkPDH3/Picsart-25-04-01-16-25-47-054.png';

interface BossXLogoMarkProps {
  className?: string;
  roundedClassName?: string;
}

export function BossXLogoMark({
  className = 'h-9 w-9',
  roundedClassName = 'rounded-xl',
}: BossXLogoMarkProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden border border-[#C9A24D]/45 bg-gradient-to-b from-[#151C2D] to-[#080C15] shadow-[inset_0_1px_0_rgba(243,215,139,0.28),0_4px_12px_-4px_rgba(0,0,0,0.45)] dark:border-[#E2BC5E]/40 ${roundedClassName} ${className}`}
    >
      {!imgError ? (
        <img
          src={BOSSX_LOGO_URL}
          alt="Logo BossX"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-contain p-0.5"
        />
      ) : (
        <span className="font-display text-xs font-bold tracking-tight text-[#E8C76A]">
          BX
        </span>
      )}
    </div>
  );
}

interface BossXLogoProps {
  collapsed?: boolean;
}

export function BossXLogo({collapsed = false}: BossXLogoProps) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <BossXLogoMark className="h-9 w-9" />

      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <span className="block font-display text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
            BossX
          </span>
          <span className="mt-0.5 block font-display text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#9A7426] dark:text-[#E8C76A] whitespace-nowrap">
            Master Access
          </span>
        </div>
      )}
    </div>
  );
}
