/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#14262B',
        paper: '#EEF2F1',
        card: '#FBFCFB',
        rule: '#D3DDDB',
        muted: '#5B6E72',
        mutedsoft: '#E3EAE9',
        brand: '#0F5C63',
        branddark: '#0A4046',
        lock: '#B8322A',
        locksoft: '#F8E3E0',
        warn: '#8A5F00',
        warnsoft: '#FBEFCF',
        ok: '#2A7348',
        oksoft: '#DDEFE4',
      },
      fontFamily: {
        sans: ['"Schibsted Grotesk"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
