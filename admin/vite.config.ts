import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Dans Docker sous Windows/macOS, les changements de fichiers ne remontent pas
    // toujours au conteneur : le polling garantit le rechargement à chaud.
    watch: {
      usePolling: process.env.VITE_USE_POLLING === 'true',
    },
  },
})
