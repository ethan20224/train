/**
 * A 2D context that draws nothing. The atlases note where each picture goes while they paint it; run on this one, their painters only tell the
 * places, which is all the shapes need.
 */
export function inkless(): CanvasRenderingContext2D {
  const any: unknown = new Proxy(function () { /* nothing */ }, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), set: () => true, apply: () => any });
  return any as CanvasRenderingContext2D;
}
