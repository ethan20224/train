// The wing checks (wings-test.ts) on Classic's build: `?hall=classic` has to be in place before anything reads core/hallVersion.ts.
(globalThis as { location?: { search: string } }).location = { search: '?hall=classic' };
await import('./wings-test');
export {};
