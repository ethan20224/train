import { decodeLight } from './lightFile';

/** Fetches, inflates and decodes baked-light files off the main thread. Message: { id, url } -> { id, data } | { id, error }. */
const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; url: string }>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };
scope.onmessage = (e) => {
  const { id, url } = e.data;
  void (async () => {
    try {
      const r = await fetch(url);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const raw = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
      const data = decodeLight(raw);
      const t = [data.map, data.dir, data.probe, ...data.uv, ...data.irr, ...data.vdir].filter((a) => a !== null).map((a) => a.buffer as ArrayBuffer);
      scope.postMessage({ id, data }, t);
    } catch (err) {
      scope.postMessage({ id, error: String(err) });
    }
  })();
};
