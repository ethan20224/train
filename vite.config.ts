import { defineConfig } from 'vite';
import { sourceHash } from './scripts/source-hash.mjs';

const env = (globalThis as { process?: { cwd(): string; env?: Record<string, string | undefined> } }).process;
const isGitHubActions = Boolean(env?.env?.GITHUB_ACTIONS);

export default defineConfig(({ command }) => ({
  base: isGitHubActions ? '/train/' : '/',
  server: { port: Number(env?.env?.PORT ?? 5173), strictPort: true },
  // keys what the farm keeps between visits; empty on the dev server, which keeps nothing
  define: { __SOURCE_HASH__: JSON.stringify(command === 'build' ? sourceHash(env!.cwd()) : '') },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
}));
