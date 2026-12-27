import { defineConfig } from 'vite';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const isGitHubActions = Boolean(env?.GITHUB_ACTIONS);

export default defineConfig({
  base: isGitHubActions ? '/train/' : '/',
  server: { port: Number(env?.PORT ?? 5173), strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
