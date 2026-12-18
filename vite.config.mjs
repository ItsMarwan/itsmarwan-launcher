import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const path = (value) => fileURLToPath(new URL(value, import.meta.url));
export default defineConfig({
  root: path('./ui'),
  resolve: { dedupe: ['react', 'react-dom'], alias: [
    { find: '@/components/CredentialBlock', replacement: path('./ui/shims/credential.tsx') },
    { find: 'next/navigation', replacement: path('./ui/shims/navigation.ts') },
    { find: 'next/link', replacement: path('./ui/shims/link.tsx') },
    { find: 'next/image', replacement: path('./ui/shims/image.tsx') },
    { find: '@/lib/download', replacement: path('./ui/shims/download.ts') },
    { find: '@/lib/api', replacement: path('./ui/shims/api.ts') },
    { find: '@', replacement: path('./ui/library') },
  ] },
  esbuild: { jsx: 'automatic' },
  css: { postcss: path('./ui') },
  build: { outDir: path('./dist'), emptyOutDir: true },
  server: { port: 1420, strictPort: true, fs: { allow: [path('./ui'), path('./node_modules')], deny: ['**/.env*', '**/.git/**', '**/*.{pem,key,pfx,p12}'] } },
});
