import AppIntents
import SwiftUI
import WidgetKit

// Widget « Mots difficiles » de Fala (écran d'accueil et écran de verrouillage).
// Deux mots français s'affichent, le portugais reste caché : on les cherche dans sa tête, puis on
// touche « Voir ». Deux nouveaux mots toutes les 2 heures, de 7 h à 23 h. Toucher le reste du
// widget ouvre Fala sur une mini-révision qui commence par le premier.

// MARK: - Données

struct WordEntry: TimelineEntry {
    let date: Date
    /// Les mots du créneau : 2 en général (1 si la liste n'en a qu'un).
    let words: [FalaShared.Word]
    /// Identifie le créneau et ses mots : « Voir » ne les révèle qu'à ce moment-là.
    let key: String
    let revealed: Bool
}

struct Provider: TimelineProvider {
    static let samples = [
        FalaShared.Word(id: "exemple1", fr: "la tasse", pt: "a chávena", tip: nil),
        FalaShared.Word(id: "exemple2", fr: "la fenêtre", pt: "a janela", tip: nil),
    ]

    func placeholder(in context: Context) -> WordEntry {
        WordEntry(date: .now, words: Self.samples, key: "", revealed: false)
    }

    func getSnapshot(in context: Context, completion: @escaping (WordEntry) -> Void) {
        let e = Self.entry(at: .now)
        completion(context.isPreview && e.words.isEmpty ? placeholder(in: context) : e)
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

    /// Mots montrés ensemble à chaque créneau.
    static let perSlot = 2

    static func entry(at date: Date) -> WordEntry {
        let all = FalaShared.loadWords()
        let s = FalaShared.slotStart(date)
        guard !all.isEmpty else { return WordEntry(date: date, words: [], key: "", revealed: false) }
        let n = all.count
        let base = ((s.day * FalaShared.slotsPerDay + s.slot) * perSlot % n + n) % n
        let words = (0..<min(perSlot, n)).map { all[(base + $0) % n] }
        let key = "\(s.day)-\(s.slot)-" + words.map(\.id).joined(separator: "+")
        let revealed = FalaShared.defaults?.string(forKey: FalaShared.revealedKey) == key
        return WordEntry(date: date, words: words, key: key, revealed: revealed)
    }
}

// MARK: - Bouton « Voir »

struct RevealWordIntent: AppIntent {
    static var title: LocalizedStringResource = "Voir les mots portugais"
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
    var height: CGFloat = 26
    var body: some View {
        RoundedRectangle(cornerRadius: 7)
            .strokeBorder(Color.falaLine, style: StrokeStyle(lineWidth: 2, dash: [5, 4]))
            .frame(width: width, height: height)
            .accessibilityLabel("Mot portugais caché")
    }
}

/// Un mot : le français, puis le portugais une fois révélé (sinon une case pointillée).
struct WordRow: View {
    let word: FalaShared.Word
    let revealed: Bool
    var fr: CGFloat = 16
    var pt: CGFloat = 18
    var tip = false

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(word.fr)
                .font(rounded(fr, .semibold))
                .foregroundStyle(Color.falaInk)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            if revealed {
                Text(word.pt)
                    .font(rounded(pt, .bold))
                    .foregroundStyle(Color.falaBlue)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if tip, let t = word.tip, !t.isEmpty {
                    Text(t)
                        .font(rounded(11, .regular))
                        .foregroundStyle(Color.falaInk2)
                        .lineLimit(1)
                }
            } else {
                HiddenSlot(width: 70, height: pt + 2)
            }
        }
    }
}

struct SmallView: View {
    let entry: WordEntry
    var body: some View {
        if entry.words.isEmpty {
            EmptyStateView()
        } else {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(entry.words, id: \.id) { WordRow(word: $0, revealed: entry.revealed, fr: 15, pt: 17) }
                Spacer(minLength: 0)
                if !entry.revealed { VoirButton(key: entry.key, compact: true) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
}

struct MediumView: View {
    let entry: WordEntry
    var body: some View {
        if entry.words.isEmpty {
            EmptyStateView()
        } else {
            HStack(alignment: .center, spacing: 14) {
                VStack(spacing: 10) {
                    Image("Sardi").resizable().scaledToFit().frame(width: 72)
                    if !entry.revealed { VoirButton(key: entry.key) }
                }
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(entry.words, id: \.id) { WordRow(word: $0, revealed: entry.revealed, fr: 17, pt: 20, tip: true) }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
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
        if entry.words.isEmpty {
            Text("Ouvre Fala").font(rounded(15, .semibold))
        } else {
            VStack(alignment: .leading, spacing: 1) {
                ForEach(entry.words, id: \.id) { w in
                    if entry.revealed {
                        (Text(w.fr + " → ").font(rounded(13, .medium)) + Text(w.pt).font(rounded(15, .bold)))
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                            .widgetAccentable()
                    } else {
                        Text(w.fr + " → ?")
                            .font(rounded(15, .semibold))
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                    }
                }
                if !entry.revealed {
                    Button(intent: RevealWordIntent(key: entry.key)) {
                        Text("Voir")
                            .font(rounded(13, .bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 2)
                            .background(Capsule().fill(.white.opacity(0.25)))
                    }
                    .buttonStyle(.plain)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// Écran de verrouillage : une ligne au-dessus de l'heure.
struct InlineView: View {
    let entry: WordEntry
    var body: some View {
        if entry.words.isEmpty {
            Text("Fala")
        } else if entry.revealed {
            Text(entry.words.map(\.pt).joined(separator: " · "))
        } else {
            Text(entry.words.map(\.fr).joined(separator: " · ") + " → ?")
        }
    }
}

struct FalaWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: WordEntry

    var body: some View {
        content
            .widgetURL(FalaShared.openURL(for: entry.words.first?.id))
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
        .description("Retrouve les mots portugais, puis touche Voir.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct FalaWidgetBundle: WidgetBundle {
    var body: some Widget {
        HardWordsWidget()
        QuizWidget()
    }
}
