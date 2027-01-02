// Copies images without transparency: opaque <from> <to>
import AppKit
let args = CommandLine.arguments
let from = NSBitmapImageRep(data: try! Data(contentsOf: URL(fileURLWithPath: args[1])))!.cgImage!
let context = CGContext(
    data: nil, width: from.width, height: from.height, bitsPerComponent: 8, bytesPerRow: 0,
    space: from.colorSpace!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
context.draw(from, in: CGRect(x: 0, y: 0, width: from.width, height: from.height))
let png = NSBitmapImageRep(cgImage: context.makeImage()!).representation(using: .png, properties: [:])!
try! png.write(to: URL(fileURLWithPath: args[2]))
