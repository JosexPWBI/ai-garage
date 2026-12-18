import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  envPrefix: ['VITE_', 'GARAGE_3D_'],
  server: {
    proxy: {
      '/api': {
        target: 'https://ai-garage-api.onrender.com',
        changeOrigin: true,
      },
    },
  },
})
