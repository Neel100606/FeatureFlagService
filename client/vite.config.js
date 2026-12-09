import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Requests to /api go to the Express server. The browser sees one origin,
    // so the httpOnly refresh cookie works without CORS settings.
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
})
