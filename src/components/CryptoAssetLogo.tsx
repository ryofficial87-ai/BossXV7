import type {MarketBaseAsset} from '../types/masternode';
import {BossXLogoMark} from './BossXLogo';

interface CryptoAssetLogoProps {
  asset: MarketBaseAsset | 'USDT';
  className?: string;
}

export function CryptoAssetLogo({
  asset,
  className = 'h-7 w-7',
}: CryptoAssetLogoProps) {
  if (asset === 'BOSSX') {
    return (
      <BossXLogoMark
        className={className}
        roundedClassName="rounded-full"
      />
    );
  }

  if (asset === 'USDT') {
    return (
      <svg
        viewBox="0 0 32 32"
        aria-label="Logo Tether USDT"
        role="img"
        className={`shrink-0 rounded-full shadow-sm ${className}`}
      >
        <circle cx="16" cy="16" r="16" fill="#26A17B" />
        <path
          fill="#FFFFFF"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M17.922 17.383v-.002c-.11.008-.677.042-1.942.042-1.01 0-1.721-.03-1.971-.042v.003c-3.888-.171-6.79-.848-6.79-1.658 0-.809 2.902-1.486 6.79-1.66v2.644c.254.018.982.061 1.988.061 1.207 0 1.812-.05 1.925-.06v-2.643c3.88.173 6.775.85 6.775 1.658 0 .81-2.895 1.485-6.775 1.657m0-3.59v-2.366h5.414V7.819H8.595v3.608h5.414v2.365c-4.4.202-7.709 1.074-7.709 2.118 0 1.044 3.309 1.915 7.709 2.118v7.582h3.913v-7.584c4.393-.202 7.694-1.073 7.694-2.116 0-1.043-3.301-1.914-7.694-2.117"
        />
      </svg>
    );
  }

  if (asset === 'BTC') {
    return (
      <svg
        viewBox="0 0 32 32"
        aria-label="Logo Bitcoin"
        role="img"
        className={`shrink-0 rounded-full shadow-sm ${className}`}
      >
        <circle cx="16" cy="16" r="16" fill="#F7931A" />
        <path
          fill="#FFFFFF"
          d="M22.5 14.1c.3-2-1.2-3.1-3.3-3.8l.7-2.7-1.7-.4-.7 2.6c-.4-.1-.9-.2-1.4-.3l.7-2.7-1.6-.4-.7 2.7c-.4-.1-.7-.2-1-.2l-2.3-.6-.4 1.8s1.2.3 1.2.3c.7.2.8.6.8 1l-.8 3.2c0 0 .1 0 .2.1h-.2l-1.1 4.5c-.1.2-.3.5-.8.4 0 0-1.2-.3-1.2-.3l-.8 1.9 2.2.5c.4.1.8.2 1.2.3l-.7 2.7 1.6.4.7-2.7c.5.1.9.2 1.3.3l-.7 2.7 1.7.4.7-2.7c2.8.5 4.9.3 5.8-2.2.7-2-.1-3.2-1.5-4 1.1-.2 1.9-1 2.1-2.5zm-3.8 5.3c-.5 2-3.9.9-5 .7l.9-3.6c1.1.3 4.6.8 4.1 2.9zm.5-5.3c-.5 1.8-3.3.9-4.2.7l.8-3.2c.9.2 3.9.7 3.4 2.5z"
        />
      </svg>
    );
  }

  if (asset === 'TRX') {
    return (
      <svg
        viewBox="0 0 32 32"
        aria-label="Logo TRON"
        role="img"
        className={`shrink-0 rounded-full shadow-sm ${className}`}
      >
        <circle cx="16" cy="16" r="16" fill="#EB0029" />
        <g
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.45"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <polygon
            points="8.5,8.5 20.6,10.9 23.8,14.0 14.6,24.2"
            fill="rgba(255,255,255,0.12)"
          />
          <line x1="8.5" y1="8.5" x2="15.3" y2="14.8" />
          <line x1="20.6" y1="10.9" x2="15.3" y2="14.8" />
          <line x1="23.8" y1="14.0" x2="15.3" y2="14.8" />
          <line x1="14.6" y1="24.2" x2="15.3" y2="14.8" />
        </g>
      </svg>
    );
  }

  if (asset === 'SOL') {
    return (
      <svg
        viewBox="0 0 32 32"
        aria-label="Logo Solana"
        role="img"
        className={`shrink-0 rounded-full shadow-sm ${className}`}
      >
        <defs>
          <linearGradient id="bossx-sol-grad" x1="6" y1="24" x2="26" y2="8" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00FFA3" />
            <stop offset="48%" stopColor="#03E1FF" />
            <stop offset="100%" stopColor="#DC1FFF" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="15.5" fill="#0B0F19" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
        <path
          fill="url(#bossx-sol-grad)"
          d="M9.2 11.6L11.4 9.2H22.8L20.6 11.6H9.2ZM9.2 14.8H20.6L22.8 17.2H11.4L9.2 14.8ZM9.2 22.8L11.4 20.4H22.8L20.6 22.8H9.2Z"
        />
      </svg>
    );
  }

  if (asset === 'BNB') {
    return (
      <svg
        viewBox="0 0 32 32"
        aria-label="Logo BNB"
        role="img"
        className={`shrink-0 rounded-full shadow-sm ${className}`}
      >
        <circle cx="16" cy="16" r="16" fill="#F3BA2F" />
        <g fill="#FFFFFF">
          <path d="M10.4 13.0L16 7.4L21.6 13.0L19.5 15.1L16 11.6L12.5 15.1L10.4 13.0Z" />
          <path d="M7.4 16L9.4 14.0L11.4 16L9.4 18.0L7.4 16Z" />
          <path d="M13.2 16L16 13.2L18.8 16L16 18.8L13.2 16Z" />
          <path d="M20.6 16L22.6 14.0L24.6 16L22.6 18.0L20.6 16Z" />
          <path d="M10.4 19.0L12.5 16.9L16 20.4L19.5 16.9L21.6 19.0L16 24.6L10.4 19.0Z" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      aria-label="Logo Ethereum"
      role="img"
      className={`shrink-0 rounded-full shadow-sm ${className}`}
    >
      <circle cx="16" cy="16" r="16" fill="#627EEA" />
      <polygon points="16,5.5 16,13.3 9.6,16.2" fill="#FFFFFF" fillOpacity="0.72" />
      <polygon points="16,5.5 22.4,16.2 16,13.3" fill="#FFFFFF" />
      <polygon points="16,13.3 16,19.9 9.6,16.2" fill="#FFFFFF" fillOpacity="0.54" />
      <polygon points="16,13.3 22.4,16.2 16,19.9" fill="#FFFFFF" fillOpacity="0.86" />
      <polygon points="16,21.1 16,26.5 9.6,17.5" fill="#FFFFFF" fillOpacity="0.72" />
      <polygon points="16,21.1 22.4,17.5 16,26.5" fill="#FFFFFF" />
    </svg>
  );
}
