/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#132958',
          navyDark: '#0D1D3E',
          orange: '#FF6600',
          orangeDark: '#E05A00',
          amber: '#FCC302',
        },
      },
    },
  },
  plugins: [],
}
