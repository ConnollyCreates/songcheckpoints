import SwiftUI

/// The look of the app. Each moment in a song gets the next color, so a song reads as a strip of colors.
enum Theme {
    static let ink = Color(hex: 0x14110F)

    private static let momentColors: [Color] = [0xFFC53D, 0xFF8F4A, 0xFF7F9C, 0xC6A2FF, 0x74BEFF, 0x55D6B2].map { Color(hex: $0) }
    private static let nightColors: [Color] = [0x3A2A05, 0x3D1C08, 0x3E1620, 0x2B1D42, 0x0F2A42, 0x0B3329].map { Color(hex: $0) }

    /// Bright color for a section. Text on it is always `ink`.
    static func color(_ index: Int) -> Color {
        index < 0 ? Color(hex: 0xE6E2DC) : momentColors[index % momentColors.count]
    }

    /// Dark version for drive mode, so the screen doesn't glare at night. Text on it uses `color(_:)`.
    static func night(_ index: Int) -> Color {
        index < 0 ? Color(hex: 0x2B2927) : nightColors[index % nightColors.count]
    }

    /// Quick to start, soft to land. Used whenever sections change size.
    static let shift = Animation.spring(response: 0.42, dampingFraction: 0.84)
    /// A little bounce, for things that answer a tap.
    static let pop = Animation.spring(response: 0.3, dampingFraction: 0.6)

    static let quickNames = ["Drop", "Chorus", "Verse"]
    static let allNames = ["Drop", "Chorus", "Verse", "Build", "Break", "Solo"]
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

extension Font {
    /// Tall, narrow and heavy: long names stay large and readable at arm's length.
    static func display(_ size: CGFloat) -> Font {
        .system(size: size, weight: .heavy).width(.compressed)
    }
}

/// Every button dips slightly under the finger.
struct PressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.95 : 1)
            .opacity(configuration.isPressed && reduceMotion ? 0.7 : 1)
            .animation(Theme.pop, value: configuration.isPressed)
    }
}

/// Square, solid button used for the main action on a screen.
struct BlockLabel: View {
    let title: String
    var fill: Color = Theme.ink
    var text: Color = .white
    var height: CGFloat = 60

    var body: some View {
        Text(title)
            .font(.title3.weight(.heavy))
            .foregroundStyle(text)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .frame(maxWidth: .infinity, minHeight: height)
            .background(fill)
    }
}
