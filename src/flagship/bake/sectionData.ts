/** URLs of the baked light files (bake/data/<section id>.light), one per section that has been baked. */
const files: Record<string, string> = typeof window === 'undefined' ? {} : import.meta.glob<string>('./data/*.light', { query: '?url', import: 'default', eager: true });

export function lightUrl(id: string): string | null {
  return files[`./data/${id}.light`] ?? null;
}
