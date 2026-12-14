import AppKit
import Foundation

let input = FileHandle.standardInput.readDataToEndOfFile()
guard let obj = try JSONSerialization.jsonObject(with: input) as? [String: String],
      let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1200, pixelsHigh: 630,
                                   bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                   colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
      let context = NSGraphicsContext(bitmapImageRep: image),
      CommandLine.arguments.count == 2 else { exit(1) }
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = context
NSColor(srgbRed: 0.055, green: 0.061, blue: 0.071, alpha: 1).setFill()
NSBezierPath(rect: NSRect(x: 0, y: 0, width: 1200, height: 630)).fill()
let face = NSColor(srgbRed: 0.96, green: 0.96, blue: 0.94, alpha: 1)
let muted = NSColor(srgbRed: 0.76, green: 0.79, blue: 0.84, alpha: 1)
let accent = NSColor(srgbRed: 0.68, green: 0.74, blue: 1.0, alpha: 1)
func line(_ value: String, _ y: CGFloat, _ size: CGFloat, _ color: NSColor, weight: NSFont.Weight = .regular) {
  let a = NSAttributedString(string: value, attributes: [.font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color])
  let b = a.boundingRect(with: NSSize(width: 1072, height: 130), options: [.usesLineFragmentOrigin, .usesFontLeading])
  a.draw(with: NSRect(x: 64, y: 630-y-b.height-4, width: 1072, height: b.height+4), options: [.usesLineFragmentOrigin, .usesFontLeading])
}
line("ACCESS · TOKENIZED EQUITY QUOTES", 62, 20, accent, weight:.semibold)
line(obj["name"]!, 110, 40, face, weight:.semibold)
line(obj["big"]!, 181, 128, face, weight:.bold)
line(obj["unit"]!, 350, 34, face, weight:.medium)
line(obj["sub"]!, 419, 29, muted)
line(obj["foot"]!, 548, 20, muted)
NSGraphicsContext.restoreGraphicsState()
guard let data = image.representation(using: .png, properties: [:]) else {exit(1)}
try data.write(to: URL(fileURLWithPath: CommandLine.arguments[1]),options:.atomic)
