import AppIntents
import SwiftUI
import WidgetKit

// Widget « Mots difficiles » de Fala (écran d'accueil et écran de verrouillage).
// Le mot français s'affiche, le portugais reste caché : on le cherche dans sa tête, puis on
// touche « Voir ». Un nouveau mot toutes les 2 heures, de 7 h à 23 h. Toucher le reste du
// widget ouvre Fala sur une mini-révision qui commence par ce mot.

// MARK: - Données

struct WordEntry: TimelineEntry {
    let date: Date
    let word: FalaShared.Word?
    /// Identifie le créneau et le mot : « Voir » ne révèle que ce mot-là, à ce moment-là.
    let key: String
    let revealed: Bool
}

struct Provider: TimelineProvider {
    static let sample = FalaShared.Word(id: "exemple", fr: "la tasse", pt: "a chávena", tip: nil)

    func placeholder(in context: Context) -> WordEntry {
        WordEntry(date: .now, word: Self.sample, key: "", revealed: false)
    }

    func getSnapshot(in context: Context, completion: @escaping (WordEntry) -> Void) {
        let e = Self.entry(at: .now)
        completion(context.isPreview && e.word == nil ? placeholder(in: context) : e)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WordEntry>) -> Void) {
        var entries = [Self.entry(at: .now)]
        var t = Date.now
        for _ in 0..<FalaShared.slotsPerDay {
            t = FalaShared.nextSlot(after: t)
            entries.append(Self.entry(at: t))
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    static func entry(at date: Date) -> WordEntry {
        let words = FalaShared.loadWords()
        let s = FalaShared.slotStart(date)
        guard !words.isEmpty else { return WordEntry(date: date, word: nil, key: "", revealed: false) }
        let n = words.count
        let index = ((s.day * FalaShared.slotsPerDay + s.slot) % n + n) % n
        let word = words[index]
        let key = "\(s.day)-\(s.slot)-\(word.id)"
        let revealed = FalaShared.defaults?.string(forKey: FalaShared.revealedKey) == key
        return WordEntry(date: date, word: word, key: key, revealed: revealed)
    }
}

// MARK: - Bouton « Voir »

struct RevealWordIntent: AppIntent {
    static var title: LocalizedStringResource = "Voir le mot portugais"
    static var isDiscoverable = false

    @Parameter(title: "Mot")
    var key: String

    init() {}
    init(key: String) { self.key = key }

    func perform() async throws -> some IntentResult {
        FalaShared.defaults?.set(key, forKey: FalaShared.revealedKey)
        return .result()
    }
}

// MARK: - Couleurs (thème Tram 28 de Fala)

extension Color {
    init(light: UInt32, dark: UInt32) {
        func c(_ v: UInt32) -> UIColor {
            UIColor(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1)
        }
        self = Color(UIColor { $0.userInterfaceStyle == .dark ? c(dark) : c(light) })
    }

    static let falaBg = Color(light: 0xFFF8E8, dark: 0x0D1430)
    static let falaInk = Color(light: 0x1B2440, dark: 0xF3F5FF)
    static let falaInk2 = Color(light: 0x5D6582, dark: 0xA3ACD0)
    static let falaBlue = Color(light: 0x1F4FE0, dark: 0x7D9DFF)
    static let falaSun = Color(light: 0xFFC21A, dark: 0xFFC93A)
    static let falaSunInk = Color(light: 0x3A2700, dark: 0x3A2700)
    static let falaLine = Color(light: 0xECDFC2, dark: 0x2A3768)
}

func rounded(_ size: CGFloat, _ weight: Font.Weight = .semibold) -> Font {
    .system(size: size, weight: weight, design: .rounded)
}

// MARK: - Vues

struct VoirButton: View {
    let key: String
    var compact = false

    var body: some View {
        Button(intent: RevealWordIntent(key: key)) {
            Text("Voir")
                .font(rounded(compact ? 14 : 16, .bold))
                .foregroundStyle(Color.falaSunInk)
                .padding(.horizontal, compact ? 14 : 18)
                .padding(.vertical, compact ? 6 : 8)
                .background(Capsule().fill(Color.falaSun))
        }
        .buttonStyle(.plain)
    }
}

/// Emplacement du mot caché : un trait pointillé, comme une case à remplir.
struct HiddenSlot: View {
    var width: CGFloat = 86
    var body: some View {
        RoundedRectangle(cornerRadius: 8)
            .strokeBorder(Color.falaLine, style: StrokeStyle(lineWidth: 2, dash: [5, 4]))
            .frame(width: width, height: 26)
            .accessibilityLabel("Mot portugais caché")
    }
}

struct SmallView: View {
    let entry: WordEntry
    var body: some View {
        if let w = entry.word {
            VStack(alignment: .leading, spacing: 6) {
                Image("Sardi").resizable().scaledToFit().frame(width: 56, height: 28)
                Spacer(minLength: 0)
                Text(w.fr)
                    .font(rounded(19, .semibold))
                    .foregroundStyle(Color.falaInk)
                    .lineLimit(2)
                    .minimumScaleFactor(0.6)
                if entry.revealed {
                    Text(w.pt)
                        .font(rounded(21, .bold))
                        .foregroundStyle(Color.falaBlue)
                        .lineLimit(2)
                        .minimumScaleFactor(0.6)
                } else {
                    VoirButton(key: entry.key, compact: true)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            EmptyStateView()
        }
    }
}

struct MediumView: View {
    let entry: WordEntry
    var body: some View {
        if let w = entry.word {
            HStack(alignment: .center, spacing: 14) {
                Image("Sardi").resizable().scaledToFit().frame(width: 84)
                VStack(alignment: .leading, spacing: 6) {
                    Text(w.fr)
                        .font(rounded(21, .semibold))
                        .foregroundStyle(Color.falaInk)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    if entry.revealed {
                        Text(w.pt)
                            .font(rounded(24, .bold))
                            .foregroundStyle(Color.falaBlue)
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                        if let tip = w.tip, !tip.isEmpty {
                            Text(tip)
                                .font(rounded(13, .regular))
                                .foregroundStyle(Color.falaInk2)
                                .lineLimit(3)
                                .minimumScaleFactor(0.85)
                        }
                    } else {
                        HStack(spacing: 10) {
                            HiddenSlot()
                            VoirButton(key: entry.key)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            EmptyStateView()
        }
    }
}

struct EmptyStateView: View {
    var body: some View {
        VStack(spacing: 6) {
            Image("Sardi").resizable().scaledToFit().frame(width: 72)
            Text("Ouvre Fala pour voir tes mots")
                .font(rounded(14, .medium))
                .foregroundStyle(Color.falaInk2)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Écran de verrouillage : rectangle sous l'heure. iOS le colore lui-même (monochrome).
struct RectangularView: View {
    let entry: WordEntry
    var body: some View {
        if let w = entry.word {
            VStack(alignment: .leading, spacing: 2) {
                Text(w.fr)
                    .font(rounded(15, .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                if entry.revealed {
                    Text(w.pt)
                        .font(rounded(19, .bold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .widgetAccentable()
                } else {
                    Button(intent: RevealWordIntent(key: entry.key)) {
                        Text("Voir")
                            .font(rounded(14, .bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 3)
                            .background(Capsule().fill(.white.opacity(0.25)))
                    }
                    .buttonStyle(.plain)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Text("Ouvre Fala").font(rounded(15, .semibold))
        }
    }
}

/// Écran de verrouillage : une ligne au-dessus de l'heure.
struct InlineView: View {
    let entry: WordEntry
    var body: some View {
        if let w = entry.word {
            Text("\(w.fr) → \(entry.revealed ? w.pt : "?")")
        } else {
            Text("Fala")
        }
    }
}

struct FalaWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: WordEntry

    var body: some View {
        content
            .widgetURL(FalaShared.openURL(for: entry.word?.id))
            .containerBackground(for: .widget) {
                switch family {
                case .accessoryRectangular, .accessoryInline, .accessoryCircular: Color.clear
                default: Color.falaBg
                }
            }
    }

    @ViewBuilder var content: some View {
        switch family {
        case .systemMedium: MediumView(entry: entry)
        case .accessoryRectangular: RectangularView(entry: entry)
        case .accessoryInline: InlineView(entry: entry)
        default: SmallView(entry: entry)
        }
    }
}

struct HardWordsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: FalaShared.widgetKind, provider: Provider()) { entry in
            FalaWidgetView(entry: entry)
        }
        .configurationDisplayName("Mots difficiles")
        .description("Retrouve le mot portugais, puis touche Voir.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct FalaWidgetBundle: WidgetBundle {
    var body: some Widget {
        HardWordsWidget()
    }
}
