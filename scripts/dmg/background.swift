import AppKit

// Finder draws the actual icons and their labels over this 630 × 332 point canvas.
let size = NSSize(width: 630, height: 332)
let image = NSImage(size: size)
let ink = NSColor(srgbRed: 0.957, green: 0.918, blue: 0.855, alpha: 1)
func center(_ value: String, _ font: NSFont, _ y: CGFloat) {
    let line = NSAttributedString(string: value, attributes: [.font: font, .foregroundColor: ink])
    let extent = line.size()
    precondition(extent.width < 608)
    line.draw(at: NSPoint(x: (size.width - extent.width) / 2, y: y - extent.height / 2))
}
for scale in [1, 2] {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 630 * scale,
        pixelsHigh: 332 * scale, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
        isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = size
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)!
    let ctx = NSGraphicsContext.current!.cgContext
    ctx.translateBy(x: 0, y: size.height)
    ctx.scaleBy(x: 1, y: -1)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: true)
    NSColor(srgbRed: 0.098, green: 0.098, blue: 0.09, alpha: 1).setFill()
    NSRect(origin: .zero, size: size).fill()
    NSColor.white.withAlphaComponent(0.063).setFill()
    for y in stride(from: 27.0, to: 332, by: 31.5) {
        NSRect(x: 0, y: y, width: 630, height: 1).fill()
    }
    ink.withAlphaComponent(0.11).setFill()
    NSRect(x: 50, y: 0, width: 1, height: 332).fill()
    center("Drag compose to Applications", NSFont(name: "Georgia", size: 28)!, 47)
    center("Open compose from Applications. If macOS can’t verify this beta, click Done.",
           .systemFont(ofSize: 15), 263)
    center("System Settings → Privacy & Security → Open Anyway",
           .systemFont(ofSize: 15, weight: .semibold), 289)
    ink.setFill()
    ctx.translateBy(x: 256, y: 104)
    ctx.move(to: CGPoint(x: 3, y: 42))
    ctx.addQuadCurve(to: CGPoint(x: 107, y: 30), control: CGPoint(x: 48, y: 5))
    ctx.addQuadCurve(to: CGPoint(x: 3, y: 42), control: CGPoint(x: 48, y: 13))
    ctx.move(to: CGPoint(x: 87, y: 10))
    ctx.addQuadCurve(to: CGPoint(x: 115, y: 30), control: CGPoint(x: 99, y: 22))
    ctx.addQuadCurve(to: CGPoint(x: 84, y: 43), control: CGPoint(x: 98, y: 33))
    ctx.addQuadCurve(to: CGPoint(x: 106, y: 29), control: CGPoint(x: 90, y: 34))
    ctx.addQuadCurve(to: CGPoint(x: 87, y: 10), control: CGPoint(x: 96, y: 24))
    ctx.fillPath()
    NSGraphicsContext.restoreGraphicsState()
    image.addRepresentation(rep)
}
try image.tiffRepresentation!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
