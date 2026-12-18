import type { Config } from 'tailwindcss';

export default {
  content: ['./ui/**/*.{js,ts,jsx,tsx,html}'],
  theme: {
    extend: {
      colors: {
        // True black identity - surfaces stay neutral, not blue-tinted, so blue
        // reads as the one deliberate accent rather than bleeding into the grays.
        ink: '#000000',
        surface: '#0A0A0B',
        surface2: '#141416',
        surface3: '#1C1C1F',
        // Hairlines are white-at-low-alpha (not opaque greys) so borders read as glass edges
        // on top of translucent panels, exactly like the navbar's rounded glass shell.
        line: 'rgb(255 255 255 / 0.09)',
        lineBright: 'rgb(255 255 255 / 0.18)',
        frame: '#000000',

        // Signature accent - sampled from the logo's blue so every button, focus ring and
        // highlight matches the mark in the navbar. It's the only saturated colour on the page.
        blue: '#2D7EEA',
        blueDim: '#0D2040',
        blueBright: '#5CA3F5',
        blueSoft: '#9CC4F8',

        // Status / semantic - functional only, never decorative
        amber: '#E2A23F',
        amberDim: '#2A2013',
        green: '#38C48F',
        greenDim: '#0F2A22',
        red: '#F0576B',
        redDim: '#2E1017',

        // Sale / promo - set to match the brand blue exactly, per explicit request. Note this
        // reuses the same hue as `blue` (MEANING: automatic/instant purchase) elsewhere in the
        // system, so a sale badge and an "Instant" badge will now share a color family - flagged
        // to the user, kept as requested.
        sale: 'rgb(45 126 234)',
        saleDim: '#152A57',

        // Brand marks (BMC / Patreon / Discord icons + buttons only - not part of the site's palette)
        bmc: '#FFDD00',
        bmcInk: '#0d0c21',
        patreon: '#FFFFFF',
        patreonBg: '#000000',
        discord: '#5865F2',

        paper: '#F2F2F5',
        muted: '#8C8C94',
        muted2: '#57575F',
      },
      fontSize: {
        // Micro sizes used by labels, badges and metadata. Named (no line-height attached, so
        // existing layouts don't shift) instead of ad-hoc text-[10px] / text-[11px] values.
        '2xs': '0.625rem',
        xs2: '0.6875rem',
      },
      fontFamily: {
        // Point at the CSS variables next/font/google injects in app/layout.tsx (self-hosted,
        // loaded once) rather than bare family names, so these utilities can't silently fall
        // back to whatever same-named font the OS happens to have installed.
        display: ['var(--font-space-grotesk)', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'monospace'],
        body: ['var(--font-inter)', 'sans-serif'],
      },
      borderRadius: {
        // One rounded scale sitewide, anchored to the navbar (capsule links + 1.5rem shell).
        // Nested elements step down a size from their parent so curves stay concentric.
        md: '0.625rem',
        lg: '0.875rem',
        xl: '1rem',
        '2xl': '1.25rem',
        '3xl': '1.5rem',
        xl2: '1.25rem',
      },
      boxShadow: {
        // No coloured halos: "glow" is kept as a name but is now a plain soft drop shadow.
        glow: '0 10px 24px -14px rgba(0,0,0,0.6)',
        card: '0 1px 0 rgba(255,255,255,0.05) inset, 0 24px 48px -28px rgba(0,0,0,0.75)',
        lift: '0 24px 60px -24px rgba(0,0,0,0.65)',
        'glow-green': '0 10px 24px -14px rgba(0,0,0,0.6)',
        'glow-red': '0 10px 24px -14px rgba(0,0,0,0.6)',
        'glow-sm': '0 8px 20px -12px rgba(0,0,0,0.55)',
        ring: '0 0 0 1px rgba(45,126,234,0.4)',
        glass: '0 1px 0 rgba(255,255,255,0.06) inset, 0 30px 48px -30px rgba(0,0,0,0.9)',
      },
      animation: {
        rise: 'vkRise 320ms cubic-bezier(0.16, 1, 0.3, 1)',
        pulse: 'vkPulse 2.2s ease-in-out infinite',
        shimmer: 'vkShimmer 2.4s linear infinite',
      },
      keyframes: {
        vkRise: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        vkPulse: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(45, 126, 234, 0.35)' },
          '50%': { boxShadow: '0 0 0 7px rgba(45, 126, 234, 0)' },
        },
        vkShimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
