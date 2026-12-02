import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// BASE_PATH est fourni par la publication GitHub Pages (/portugais-pt/).
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
} as never)
