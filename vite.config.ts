import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Development only: /api is forwarded to the Node backend (npm run server).
// In production the backend serves dist/ itself, so the frontend always uses relative /api URLs.
const apiTarget = process.env.SAUNTER_API_PROXY || 'http://127.0.0.1:5191'

export default defineConfig({
  plugins: [vue()],
  server: { proxy: { '/api': { target: apiTarget, changeOrigin: false } } },
  preview: { proxy: { '/api': { target: apiTarget, changeOrigin: false } } },
})
