// The tower checks (tower-test.ts) on Classic's build: `?hall=classic` has to be in place before anything reads core/hallVersion.ts.
(globalThis as { location?: { search: string } }).location = { search: '?hall=classic' };
await import('./tower-test');
export {};
