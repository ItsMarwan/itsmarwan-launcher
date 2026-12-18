import type { ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPatreon } from '@fortawesome/free-brands-svg-icons';

interface IconProps {
  className?: string;
  color?: string;
}

/** Buy Me a Coffee mark, rendered from the local SVG asset and rounded. */
export function BmcIcon({ className, color }: IconProps) {
  return (
    <img
      src="/svg/bmc.svg"
      alt="Buy Me a Coffee"
      className={className ?? ''}
      style={{ objectFit: 'contain', color: color ?? undefined }}
    />
  );
}

/** Patreon's monogram, rendered with the FontAwesome brand glyph. */
export function PatreonIcon({ className, color }: IconProps) {
  return <FontAwesomeIcon icon={faPatreon} className={className} style={{ color: color ?? '#ffffff' }} />;
}

/** Discord's clyde-face wordmark icon. */
export function DiscordIcon({ className, color }: IconProps) {
  return (
    <svg viewBox="0 0 127.14 96.36" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} style={{ color: color ?? '#ffffff' }}>
      <path
        d="M107.7 8.07A105.15 105.15 0 0 0 81.47 0a72.06 72.06 0 0 0-3.36 6.83 97.68 97.68 0 0 0-29.11 0A72.37 72.37 0 0 0 45.64 0a105.89 105.89 0 0 0-26.25 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0 0 32.17 16.15 77.7 77.7 0 0 0 6.89-11.11 68.42 68.42 0 0 1-10.85-5.18c.91-.66 1.8-1.34 2.66-2a75.57 75.57 0 0 0 64.32 0c.87.71 1.76 1.39 2.66 2a68.68 68.68 0 0 1-10.87 5.19 77 77 0 0 0 6.89 11.1 105.25 105.25 0 0 0 32.19-16.14c2.64-27.38-4.51-51.11-18.9-72.15ZM42.45 65.69C36.18 65.69 31 60 31 53.05s5-12.65 11.43-12.65S54 46.05 53.85 53.05c.01 6.94-5.06 12.64-11.4 12.64Zm42.24 0C78.41 65.69 73.25 60 73.25 53.05s5-12.65 11.44-12.65S96.1 46.05 96 53.05c0 6.94-5.05 12.64-11.4 12.64Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Simplified, generic card-network glyphs used purely as "accepted payment methods" trust
 *  icons (the same convention every checkout page uses) - not official brand asset files. */
export function VisaIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 38 24" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect width="38" height="24" rx="4" fill="#1A1F71" />
      <text x="19" y="16.5" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontStyle="italic" fontWeight="800" fontSize="11" fill="#ffffff">
        VISA
      </text>
    </svg>
  );
}

export function MastercardIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 38 24" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect width="38" height="24" rx="4" fill="#ffffff" />
      <rect x="0.5" y="0.5" width="37" height="23" rx="3.5" fill="none" stroke="#E5E7EB" />
      <circle cx="15" cy="12" r="7" fill="#EB001B" />
      <circle cx="23" cy="12" r="7" fill="#F79E1B" fillOpacity="0.85" />
    </svg>
  );
}

/** Discover's wordmark + orange swirl, traced from the official public-domain mark
 *  (github.com/muffinresearch/payment-icons) and rescaled to fit the badge frame. */
export function DiscoverIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 38 24" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect width="38" height="24" rx="4" fill="#ffffff" />
      <rect x="0.5" y="0.5" width="37" height="23" rx="3.5" fill="none" stroke="#E5E7EB" />
      <g transform="translate(0.28,-0.024) scale(0.048)">
        <path
          fill="#F47216"
          d="M409.412,197.758c30.938,0,56.02,23.58,56.02,52.709v0.033c0,29.129-25.082,52.742-56.02,52.742
			c-30.941,0-56.022-23.613-56.022-52.742v-0.033C353.39,221.338,378.471,197.758,409.412,197.758L409.412,197.758z"
        />
        <path
          fill="#1a1a1a"
          d="M321.433,198.438c8.836,0,16.247,1.785,25.269,6.09v22.752c-8.544-7.863-15.955-11.154-25.757-11.154
			c-19.265,0-34.413,15.015-34.413,34.051c0,20.074,14.681,34.195,35.368,34.195c9.313,0,16.586-3.12,24.802-10.856v22.764
			c-9.343,4.141-16.912,5.775-25.757,5.775c-31.277,0-55.581-22.597-55.581-51.737C265.363,221.49,290.314,198.438,321.433,198.438
			L321.433,198.438z"
        />
        <path
          fill="#1a1a1a"
          d="M224.32,199.064c11.546,0,22.109,3.721,30.942,10.994l-10.748,13.248c-5.351-5.646-10.411-8.027-16.563-8.027
			c-8.854,0-15.301,4.745-15.301,10.988c0,5.354,3.618,8.188,15.944,12.482c23.364,8.043,30.289,15.176,30.289,30.926
			c0,19.193-14.976,32.554-36.319,32.554c-15.631,0-26.993-5.795-36.457-18.871l13.268-12.031
			c4.73,8.609,12.622,13.223,22.42,13.223c9.163,0,15.947-5.951,15.947-13.984c0-4.164-2.056-7.733-6.158-10.258
			c-2.066-1.195-6.158-2.977-14.199-5.646c-19.292-6.538-25.91-13.527-25.91-27.186C191.474,211.25,205.688,199.064,224.32,199.064
			L224.32,199.064z"
        />
        <polygon
          fill="#1a1a1a"
          points="459.043,200.793 481.479,200.793 509.563,267.385 538.01,200.793 560.276,200.793 514.783,302.479
			503.729,302.479"
        />
        <polygon fill="#1a1a1a" points="157.83,200.945 178.371,200.945 178.371,300.088 157.83,300.088" />
        <polygon
          fill="#1a1a1a"
          points="569.563,200.945 627.815,200.945 627.815,217.744 590.09,217.744 590.09,239.75 626.426,239.75 626.426,256.541
			590.09,256.541 590.09,283.303 627.815,283.303 627.815,300.088 569.563,300.088"
        />
        <path
          fill="#1a1a1a"
          d="M685.156,258.322c15.471-2.965,23.984-12.926,23.984-28.105c0-18.562-13.576-29.271-37.266-29.271H641.42v99.143h20.516
			V260.26h2.68l28.43,39.828h25.26L685.156,258.322z M667.938,246.586h-6.002v-30.025h6.326c12.791,0,19.744,5.049,19.744,14.697
			C688.008,241.224,681.055,246.586,667.938,246.586z"
        />
        <path
          fill="#1a1a1a"
          d="M91.845,200.945H61.696v99.143h29.992c15.946,0,27.465-3.543,37.573-11.445c12.014-9.36,19.117-23.467,19.117-38.057
			C148.379,221.327,125.157,200.945,91.845,200.945z M115.842,275.424c-6.454,5.484-14.837,7.879-28.108,7.879H82.22v-65.559h5.513
			c13.271,0,21.323,2.238,28.108,8.018c7.104,5.956,11.377,15.183,11.377,24.682C127.219,259.957,122.945,269.468,115.842,275.424z"
        />
      </g>
    </svg>
  );
}

/** Stripe Link's green pill mark: black chevron roundel + "link" wordmark, matching the
 *  brand's own badge treatment rather than the bare circle-glyph used elsewhere. */
export function LinkPayIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 38 24" xmlns="http://www.w3.org/2000/svg" className={className}>
      <rect width="38" height="24" rx="4" fill="#33E27A" />
      <circle cx="10" cy="12" r="6.5" fill="#000000" />
      <path
        d="M8.3 9.3L11.7 12L8.3 14.7"
        stroke="#ffffff"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <text x="20" y="15.8" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontSize="8.5" fill="#0a0a0a">
        link
      </text>
    </svg>
  );
}

/** Simple flat to-go-cup glyph (lid + sip hole + tapered body) for use on a solid brand tile. */
export function BmcCupIcon({ className }: IconProps) {
  // Use the packaged SVG file so its internal colors are preserved.
  return (
    <img src="/svg/bmc.svg" alt="Buy Me a Coffee" className={className ?? ''} style={{ objectFit: 'contain' }} />
  );
}

/** Colored square badge used to present a brand icon in white, e.g. in the footer contact list. */
export function IconTile({
  className,
  bgColor,
  iconColor,
  children,
}: {
  className?: string;
  bgColor: string;
  iconColor?: string;
  children: ReactNode;
}) {
  return (
    <span
      style={{ backgroundColor: bgColor, color: iconColor ?? '#ffffff' }}
      className={[
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
        className ?? '',
      ].join(' ')}
    >
      {children}
    </span>
  );
}