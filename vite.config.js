import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/TEXRA/',
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: 'react.html'
    },
    outDir: 'dist',
    emptyOutDir: true
  }
});