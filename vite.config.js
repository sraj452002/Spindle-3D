import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build` -> normal static site in dist/
// `npm run build:single` -> one self-contained index.html in dist-single/ (used for the Claude artifact)
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build:
    mode === 'single'
      ? { outDir: 'dist-single', chunkSizeWarningLimit: 6000, assetsInlineLimit: 100000000 }
      : { chunkSizeWarningLimit: 2000 },
}))
