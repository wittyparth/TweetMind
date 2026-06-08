/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './src/**/*.{ts,tsx}',
    './popup.html',
    './onboarding.html',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // X (Twitter) exact color palette
        'x-bg':          '#000000',
        'x-bg2':         '#16181c',
        'x-bg3':         '#202327',
        'x-border':      '#2f3336',
        'x-blue':        '#1d9bf0',
        'x-blue-hover':  '#1a8cd8',
        'x-text':        '#e7e9ea',
        'x-muted':       '#71767b',
        'x-hover':       'rgba(255,255,255,0.03)',
        'x-card-hover':  'rgba(255,255,255,0.05)',
        'x-green':       '#00ba7c',
        'x-red':         '#f4212e',
        'x-yellow':      '#ffd400',
        'x-purple':      '#7856ff',
        'x-pink':        '#ff7a00',
      },
      fontFamily: {
        x: ['"TwitterChirp"', '"Helvetica Neue"', 'Helvetica', 'Arial', 'sans-serif'],
      },
      borderRadius: {
        'x': '16px',
        'x-sm': '12px',
      },
      animation: {
        'shimmer': 'shimmer 1.5s infinite linear',
        'fade-in': 'fadeIn 0.15s ease-out',
        'slide-up': 'slideUp 0.2s ease-out',
        'pulse-dot': 'pulseDot 1.2s ease-in-out infinite',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        pulseDot: {
          '0%, 100%': { transform: 'scale(1)', opacity: '0.6' },
          '50%': { transform: 'scale(1.3)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
