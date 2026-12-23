// The shelter checks (shelter-test.ts) on Classic's plan and rooms: `?hall=classic` has to be in place before anything reads core/hallVersion.ts.
(globalThis as { location?: { search: string } }).location = { search: '?hall=classic' };
await import('./shelter-test');
export {};
