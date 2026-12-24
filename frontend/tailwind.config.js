/** @type {import('tailwindcss').Config} */
const rgb = (token) => `rgb(var(${token}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    fontSize: {
      xs: ['0.75rem', { lineHeight: '1.35' }],
      sm: ['0.875rem', { lineHeight: '1.45' }],
      base: ['1rem', { lineHeight: '1.4' }],
      xl: ['1.25rem', { lineHeight: '1.25' }],
      '2xl': ['1.625rem', { lineHeight: '1.15' }],
    },
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        code: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', '"Liberation Mono"', 'monospace'],
      },
      colors: {
        surface: {
          DEFAULT: rgb('--nlg-slate-50-rgb'),
          card: rgb('--nlg-slate-0-rgb'),
          muted: rgb('--nlg-slate-100-rgb'),
          line: rgb('--nlg-slate-200-rgb'),
        },
        brand: {
          navy: rgb('--nlg-navy-800-rgb'),
          navyDark: rgb('--nlg-navy-900-rgb'),
          navyMid: rgb('--nlg-navy-700-rgb'),
          orange: rgb('--nlg-orange-brand-rgb'),
          orangeSolid: rgb('--nlg-orange-500-rgb'),
          orangeLink: rgb('--nlg-orange-600-rgb'),
          orangeDark: rgb('--nlg-orange-700-rgb'),
          amber: rgb('--nlg-amber-brand-rgb'),
        },
        status: {
          okBg: rgb('--nlg-teal-50-rgb'),
          okBorder: rgb('--nlg-teal-200-rgb'),
          okText: rgb('--nlg-teal-800-rgb'),
          okSolid: rgb('--nlg-teal-600-rgb'),
          warnBg: rgb('--nlg-ochre-50-rgb'),
          warnBorder: rgb('--nlg-ochre-200-rgb'),
          warnText: rgb('--nlg-ochre-800-rgb'),
          warnSolid: rgb('--nlg-ochre-600-rgb'),
          errBg: rgb('--nlg-crimson-50-rgb'),
          errBorder: rgb('--nlg-crimson-200-rgb'),
          errText: rgb('--nlg-crimson-800-rgb'),
          errSolid: rgb('--nlg-crimson-600-rgb'),
          infoBg: rgb('--nlg-info-50-rgb'),
          infoBorder: rgb('--nlg-info-200-rgb'),
          infoText: rgb('--nlg-navy-800-rgb'),
          infoSolid: rgb('--nlg-navy-600-rgb'),
        },
      },
      boxShadow: {
        card: 'var(--nlg-shadow-card)',
        elevated: 'var(--nlg-shadow-elevated)',
        navy: 'var(--nlg-shadow-navy)',
        accent: 'var(--nlg-shadow-accent)',
      },
    },
  },
  plugins: [],
}
