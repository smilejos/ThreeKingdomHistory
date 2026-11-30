import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' so the build works on GitHub Pages sub-paths and Cloudflare Pages alike.
export default defineConfig({ plugins: [react()], base: './' });
