// Draws the other two images for the App Store: header.png, and search.png from two of the screenshots.
//   swiftc -parse-as-library images.swift ../../targets/widget/PoppyArt.swift -o images && ./images <folder of screenshots> <output folder>
import AppKit
import CoreText

@main enum Images {
    /// Where the large widget is in the screenshot, without its bright rim. An iOS version may move it.
    static let widgetInShot = CGRect(x: 83, y: 273, width: 1041, height: 1089)
    static let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../..")
    // As in src/theme.ts.
    static let top = color(0x214651), bottom = color(0x0C3540), textColor = color(0xC3C6F7)
    static let orange = 0xFA8205, green = 0x4DB012

    static var size = CGSize.zero
    static var context: CGContext!

    static func main() throws {
        let args = CommandLine.arguments
        let shots = URL(fileURLWithPath: args[1]), output = URL(fileURLWithPath: args[2])
        let font = root.appendingPathComponent("assets/RobotoMono-Regular.ttf")
        guard CTFontManagerRegisterFontsForURL(font as CFURL, .process, nil) else { fatalError("No font at \(font.path)") }

        start(width: 3840, height: 1646)
        try header()
        try save(output.appendingPathComponent("header.png"))

        let app = try image(shots.appendingPathComponent("1-app-all.png"))
        let home = try image(shots.appendingPathComponent("2-widget.png"))
        guard app.width == 1206, home.width == 1206 else { fatalError("These are not from a 6.3-inch iPhone") }
        start(width: 3840, height: 2560)
        search(app, home)
        try save(output.appendingPathComponent("search.png"))
    }

    // MARK: The images

    /// "POPPY" in big letters that are made of small ones, behind a field of poppies.
    static func header() throws {
        let letters = [
            "P": ["#####.", "######", "##..##", "##..##", "######", "#####.", "##....", "##...."],
            "O": [".####.", "######", "##..##", "##..##", "##..##", "##..##", "######", ".####."],
            "Y": ["##..##", "##..##", "##..##", ".####.", "..##..", "..##..", "..##..", "..##.."],
        ]
        // The same field as in the app, then the widget's.
        let source = try String(contentsOf: root.appendingPathComponent("src/Poppies.tsx"), encoding: .utf8)
        let app = source.components(separatedBy: "String.raw`\n")[1].components(separatedBy: "\n`")[0]
        let field = Field(cell: 25.2, line: 51.3, x: 24, pieces: [(0, app), (35, PoppyArt.medium), (96, PoppyArt.small), (117, app)], margin: 8)
        let covered = field.covered()

        let cell = 32.4, line = 65.7
        for (n, letter) in "POPPY".enumerated() {
            for (row, blocks) in letters[String(letter)]!.enumerated() {
                for (column, block) in blocks.enumerated() where block == "#" {
                    for i in 0..<6 { // each block is 3 by 2
                        let x = 197 + Double(n * 22 + column * 3 + i % 3) * cell
                        let baseline = 125 + Double(row * 2 + i / 3) * line
                        let box = CGRect(x: x + 9, y: baseline - 30, width: cell - 18, height: 20) // may touch a poppy
                        if covered.contains(where: { $0.intersects(box) }) { continue }
                        text(String(letter), x: x, baseline: baseline, size: cell / 0.6, color(0x4B8796), bold: true)
                    }
                }
            }
        }
        field.draw(stems: color(green), petals: color(orange), bold: true)
    }

    static func search(_ app: CGImage, _ home: CGImage) {
        Field(cell: 34.2, line: 67, x: 20, pieces: [(0, PoppyArt.medium), (64, PoppyArt.small), (85, PoppyArt.medium)])
            .draw(stems: color(green, 0.5), petals: color(orange, 0.55))
        text("live transit times", x: 190, baseline: 436, size: 203, textColor)
        text("in one swipe", x: 190, baseline: 725, size: 203, textColor)
        picture(home.cropping(to: widgetInShot)!, in: CGRect(x: 558, y: 958, width: 1334, height: 1395), radius: 116)
        phone(app)
    }

    // MARK: Parts

    /// Poppies along the bottom. Each piece starts at a column.
    struct Field {
        var cell: Double, line: Double, x: Double
        var pieces: [(column: Int, art: String)]
        var margin = 24.0 // below

        private func each(_ body: (_ row: String, _ x: Double, _ baseline: Double) -> Void) {
            for (column, art) in pieces {
                let rows = art.components(separatedBy: "\n")
                for (i, row) in rows.enumerated() {
                    body(row, x + Double(column) * cell, size.height - margin - Double(rows.count - 1 - i) * line)
                }
            }
        }

        func draw(stems: CGColor, petals: CGColor, bold: Bool = false) {
            each { row, x, baseline in
                for (isStem, color) in [(true, stems), (false, petals)] {
                    let part = String(row.map { $0 == " " || #"|/\X0"#.contains($0) == isStem ? $0 : " " })
                    text(part, x: x, baseline: baseline, size: cell / 0.6, color, bold: bold) // each character is 0.6 wide
                }
            }
        }

        /// Where its characters are.
        func covered() -> [CGRect] {
            var boxes: [CGRect] = []
            each { row, x, baseline in
                for (i, character) in row.enumerated() where character != " " {
                    boxes.append(CGRect(x: x + Double(i) * cell, y: baseline - line * 0.7, width: cell, height: line * 0.8))
                }
            }
            return boxes
        }
    }

    static func phone(_ app: CGImage) {
        let screen = CGRect(x: 2618, y: 149, width: 1038, height: 1038 * Double(app.height) / Double(app.width))
        let body = screen.insetBy(dx: -28, dy: -28)
        context.saveGState()
        shadow()
        context.addPath(rounded(body, 168))
        context.setFillColor(color(0x05070A))
        context.fillPath()
        context.restoreGState()
        context.addPath(rounded(body, 168))
        context.setStrokeColor(color(0x8A939B))
        context.setLineWidth(5)
        context.strokePath()
        picture(app, in: screen, radius: 140, hasShadow: false)
    }

    static func picture(_ image: CGImage, in rect: CGRect, radius: Double, hasShadow: Bool = true) {
        let path = rounded(rect, radius)
        if hasShadow {
            context.saveGState()
            shadow()
            context.addPath(path)
            context.setFillColor(bottom)
            context.fillPath()
            context.restoreGState()
        }
        context.saveGState()
        context.addPath(path)
        context.clip()
        context.draw(image, in: flipped(rect))
        context.restoreGState()
        if hasShadow { // its color is much like the background's
            context.addPath(path)
            context.setStrokeColor(color(0xFFFFFF, 0.2))
            context.setLineWidth(4)
            context.strokePath()
        }
    }

    static func shadow() {
        context.setShadow(offset: CGSize(width: 0, height: -16), blur: 60, color: color(0x000000, 0.6))
    }

    static func text(_ string: String, x: Double, baseline: Double, size fontSize: Double, _ color: CGColor, bold: Bool = false) {
        let font = CTFontCreateWithName("RobotoMono-Regular" as CFString, fontSize, nil)
        var attributes: [NSAttributedString.Key: Any] = [
            .init(kCTFontAttributeName as String): font, .init(kCTForegroundColorAttributeName as String): color,
        ]
        if bold { // there is only the regular font
            attributes[.init(kCTStrokeWidthAttributeName as String)] = -3.5
            attributes[.init(kCTStrokeColorAttributeName as String)] = color
        }
        context.textPosition = CGPoint(x: x, y: size.height - baseline)
        CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: string, attributes: attributes)), context)
    }

    // MARK: Drawing

    /// A new image, with the app's background.
    static func start(width: Int, height: Int) {
        size = CGSize(width: width, height: height)
        let space = CGColorSpace(name: CGColorSpace.sRGB)!
        context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space,
            bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)! // the App Store takes no transparency
        context.interpolationQuality = .high
        let gradient = CGGradient(colorsSpace: space, colors: [bottom, top] as CFArray, locations: nil)!
        context.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: 0, y: height), options: [])
    }

    static func save(_ url: URL) throws {
        try NSBitmapImageRep(cgImage: context.makeImage()!).representation(using: .png, properties: [:])!.write(to: url)
    }

    /// From coordinates that start at the top.
    static func flipped(_ r: CGRect) -> CGRect { CGRect(x: r.minX, y: size.height - r.maxY, width: r.width, height: r.height) }
    static func rounded(_ r: CGRect, _ radius: Double) -> CGPath {
        CGPath(roundedRect: flipped(r), cornerWidth: radius, cornerHeight: radius, transform: nil)
    }
    static func color(_ hex: Int, _ alpha: Double = 1) -> CGColor {
        CGColor(srgbRed: Double(hex >> 16) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255, alpha: alpha)
    }
    static func image(_ url: URL) throws -> CGImage { NSBitmapImageRep(data: try Data(contentsOf: url))!.cgImage! }
}
