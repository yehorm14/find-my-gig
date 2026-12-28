import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import {viteSingleFile} from 'vite-plugin-singlefile'
export default defineConfig({plugins:[react(),tailwind(),viteSingleFile()],build:{assetsInlineLimit:1e8,chunkSizeWarningLimit:1e5}})
