import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f2f6fc',
          100: '#e2eaf7',
          300: '#9ab4e0',
          500: '#3b63b8',
          600: '#2d4f97',
          700: '#243f79',
          900: '#162754',
        },
      },
    },
  },
  plugins: [],
};

export default config;
