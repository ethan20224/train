import { defineConfig } from 'vite';

declare const process: { env: Record<string, string | undefined> }; // node, without @types/node

const isGitHubActions = Boolean(
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.GITHUB_ACTIONS,
);

export default defineConfig({
  base: isGitHubActions ? '/train/' : '/',
  server: { port: Number(process.env.PORT ?? 5173), strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
