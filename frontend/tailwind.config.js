/** @type {import('tailwindcss').Config} */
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
      colors: {
        surface: {
          DEFAULT: '#F4F6FA',
          muted: '#EAEFF7',
          line: '#DDE4F0',
        },
        brand: {
          navy: '#132958',
          navyDark: '#0D1D3E',
          orange: '#FF6600',
          orangeDark: '#DC5700',
          amber: '#FCC302',
        },
        status: {
          okBg: '#E6F2F0',
          okBorder: '#9ECBC3',
          okText: '#0F5148',
          okSolid: '#156A5E',
          warnBg: '#FEF6DA',
          warnBorder: '#EFC95C',
          warnText: '#764800',
          warnSolid: '#B87100',
          errBg: '#FBECE9',
          errBorder: '#E5B0A8',
          errText: '#8A2319',
          errSolid: '#AE2C20',
          infoBg: '#EAF0FA',
          infoBorder: '#B4C5E1',
          infoText: '#132958',
          infoSolid: '#274B8D',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(19, 41, 88, 0.06), 0 4px 14px rgba(19, 41, 88, 0.04)',
        elevated: '0 10px 28px rgba(13, 29, 62, 0.16), 0 2px 6px rgba(13, 29, 62, 0.08)',
        navy: '0 2px 8px rgba(19, 41, 88, 0.24)',
        accent: '0 2px 8px rgba(220, 87, 0, 0.28)',
      },
    },
  },
  plugins: [],
}
