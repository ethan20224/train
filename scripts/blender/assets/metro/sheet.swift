// Labelled contact sheet: swift sheet.swift <out.png> <cols> <image> <label> [<image> <label> ...]
// Tiles keep their size (all images must share one size); a dark label bar sits under each tile.
import AppKit

let a = CommandLine.arguments
guard a.count >= 5 else { print("usage: sheet <out> <cols> <img> <label> ..."); exit(1) }
let out = a[1], cols = Int(a[2])!
var items: [(NSImage, String)] = []
var i = 3
while i + 1 < a.count { if let im = NSImage(contentsOfFile: a[i]) { items.append((im, a[i + 1])) } else { print("missing \(a[i])") }; i += 2 }
let rep0 = items[0].0.representations[0]
let tw = rep0.pixelsWide, th = rep0.pixelsHigh
let bar = max(36, th / 20), rows = (items.count + cols - 1) / cols
let W = cols * tw, H = rows * (th + bar)
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
rep.size = NSSize(width: W, height: H)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor(calibratedWhite: 0.08, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: W, height: H).fill()
let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: CGFloat(bar) * 0.55, weight: .medium), .foregroundColor: NSColor(calibratedWhite: 0.92, alpha: 1)]
for (k, it) in items.enumerated() {
    let c = k % cols, r = k / cols
    let x = c * tw, yTop = r * (th + bar)
    let y = H - yTop - th
    it.0.draw(in: NSRect(x: x, y: y, width: tw, height: th), from: .zero, operation: .copy, fraction: 1.0)
    (it.1 as NSString).draw(at: NSPoint(x: CGFloat(x) + 14, y: CGFloat(y) - CGFloat(bar) * 0.78), withAttributes: attrs)
}
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
print("wrote \(out) \(W)x\(H)")
