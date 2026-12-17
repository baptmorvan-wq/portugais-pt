import AppIntents
import SwiftUI
import WidgetKit

// Widget « Quiz » de Fala : un mot difficile en français et des traductions à toucher
// (3 sur l'écran d'accueil, 2 sur l'écran de verrouillage). Juste ou faux s'affiche
// quelques secondes, puis un autre mot arrive. Sans réponse, le mot change toutes les 2 heures.

struct QuizEntry: TimelineEntry {
    let date: Date
    let word: FalaShared.Word?
    /// Position du mot (sert à l'identifier dans la réponse).
    let position: Int
    /// Traductions proposées, dans l'ordre affiché.
    let choices: [String]
    /// Réponse touchée, pendant l'affichage du résultat.
    let chosen: String?
}

private struct LastAnswer: Codable {
    let position: Int
    let chosen: String
    let at: Date
}

enum Quiz {
    /// Durée d'affichage de « juste / faux » avant le mot suivant.
    static let resultSeconds: TimeInterval = 6

    /// Mélange stable (le même à chaque rechargement du widget).
    static func stableHash(_ s: String) -> UInt64 {
        var h: UInt64 = 5381
        for u in s.unicodeScalars { h = (h &* 33) ^ UInt64(u.value) }
        return h
    }

    static func choices(for w: FalaShared.Word, position: Int, count: Int) -> [String] {
        let wrong = (w.wrong ?? []).filter { $0 != w.pt }.prefix(count - 1)
        var all = [w.pt] + wrong
        // Bonne réponse à une place qui change d'un mot à l'autre.
        let k = Int(stableHash("\(w.id)#\(position)") % UInt64(all.count))
        all.swapAt(0, k)
        return all
    }

    static var done: Int { FalaShared.defaults?.integer(forKey: FalaShared.quizDoneKey) ?? 0 }

    fileprivate static var last: LastAnswer? {
        guard let d = FalaShared.defaults?.data(forKey: FalaShared.quizLastKey) else { return nil }
        return try? JSONDecoder().decode(LastAnswer.self, from: d)
    }

    /// Le mot montré à un moment donné : il avance d'un cran à chaque créneau de 2 h et à chaque réponse.
    static func position(at date: Date, done: Int) -> Int {
        let s = FalaShared.slotStart(date)
        return s.day * FalaShared.slotsPerDay + s.slot + done
    }

    static func entry(at date: Date, count: Int, words: [FalaShared.Word], position p: Int, chosen: String?) -> QuizEntry {
        guard !words.isEmpty else { return QuizEntry(date: date, word: nil, position: p, choices: [], chosen: nil) }
        let n = words.count
        // Décalé de 1 par rapport au widget « Mots difficiles », pour ne pas montrer le même mot.
        let w = words[((p + 1) % n + n) % n]
        return QuizEntry(date: date, word: w, position: p, choices: choices(for: w, position: p, count: count), chosen: chosen)
    }
}

struct AnswerQuizIntent: AppIntent {
    static var title: LocalizedStringResource = "Répondre au quiz"
    static var isDiscoverable = false

    @Parameter(title: "Mot")
    var position: Int
    @Parameter(title: "Réponse")
    var chosen: String

    init() {}
    init(position: Int, chosen: String) {
        self.position = position
        self.chosen = chosen
    }

    func perform() async throws -> some IntentResult {
        guard let d = FalaShared.defaults else { return .result() }
        // Une seule réponse par mot (un double toucher ne fait pas sauter de mot).
        if Quiz.last?.position != position {
            d.set(Quiz.done + 1, forKey: FalaShared.quizDoneKey)
            if let data = try? JSONEncoder().encode(LastAnswer(position: position, chosen: chosen, at: .now)) {
                d.set(data, forKey: FalaShared.quizLastKey)
            }
        }
        return .result()
    }
}

struct QuizProvider: TimelineProvider {
    let count: (WidgetFamily) -> Int = { $0 == .accessoryRectangular ? 2 : 3 }

    func placeholder(in context: Context) -> QuizEntry {
        let w = FalaShared.Word(id: "exemple", fr: "la tasse", pt: "a chávena", tip: nil, wrong: ["a janela", "a cadeira"])
        return QuizEntry(date: .now, word: w, position: 0, choices: Quiz.choices(for: w, position: 0, count: count(context.family)), chosen: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (QuizEntry) -> Void) {
        let words = FalaShared.loadWords()
        if words.isEmpty, context.isPreview { return completion(placeholder(in: context)) }
        completion(Quiz.entry(at: .now, count: count(context.family), words: words, position: Quiz.position(at: .now, done: Quiz.done), chosen: nil))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<QuizEntry>) -> Void) {
        let words = FalaShared.loadWords()
        let c = count(context.family)
        let done = Quiz.done
        let now = Date.now
        var entries: [QuizEntry] = []
        var t = now
        // Juste après une réponse : le résultat, puis le mot suivant quelques secondes plus tard.
        if let last = Quiz.last, now.timeIntervalSince(last.at) < Quiz.resultSeconds {
            entries.append(Quiz.entry(at: now, count: c, words: words, position: last.position, chosen: last.chosen))
            t = last.at.addingTimeInterval(Quiz.resultSeconds)
        }
        entries.append(Quiz.entry(at: t, count: c, words: words, position: Quiz.position(at: t, done: done), chosen: nil))
        for _ in 0..<FalaShared.slotsPerDay {
            t = FalaShared.nextSlot(after: t)
            entries.append(Quiz.entry(at: t, count: c, words: words, position: Quiz.position(at: t, done: done), chosen: nil))
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

extension Color {
    static let falaMint = Color(light: 0x17C27D, dark: 0x2BD38F)
    static let falaCoral = Color(light: 0xFF6A3D, dark: 0xFF7A50)
    static let falaSurface = Color(light: 0xFFFFFF, dark: 0x172146)
}

/// Une traduction à toucher (écran d'accueil). Après la réponse : verte si juste, rouge si choisie à tort.
struct ChoiceButton: View {
    let entry: QuizEntry
    let choice: String
    var size: CGFloat = 15

    var body: some View {
        let answered = entry.chosen != nil
        let right = choice == entry.word?.pt
        let picked = choice == entry.chosen
        let fill: Color = answered ? (right ? .falaMint : (picked ? .falaCoral : .falaSurface)) : .falaSurface
        let ink: Color = answered && (right || picked) ? .white : .falaInk
        let label = HStack(spacing: 4) {
            if answered && right { Image(systemName: "checkmark").font(.system(size: size - 3, weight: .heavy)) }
            if answered && picked && !right { Image(systemName: "xmark").font(.system(size: size - 3, weight: .heavy)) }
            Text(choice).font(rounded(size, .semibold)).lineLimit(1).minimumScaleFactor(0.6)
        }
        .foregroundStyle(ink)
        .frame(maxWidth: .infinity, minHeight: size + 12)
        .padding(.horizontal, 6)
        .background(RoundedRectangle(cornerRadius: 10).fill(fill))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Color.falaLine, lineWidth: answered ? 0 : 1.5))
        .opacity(answered && !right && !picked ? 0.45 : 1)

        if answered {
            label
        } else {
            Button(intent: AnswerQuizIntent(position: entry.position, chosen: choice)) { label }.buttonStyle(.plain)
        }
    }
}

struct QuizSmallView: View {
    let entry: QuizEntry
    var body: some View {
        if let w = entry.word {
            VStack(alignment: .leading, spacing: 5) {
                Text(w.fr)
                    .font(rounded(16, .bold))
                    .foregroundStyle(Color.falaInk)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                ForEach(entry.choices, id: \.self) { ChoiceButton(entry: entry, choice: $0, size: 13) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            EmptyStateView()
        }
    }
}

struct QuizMediumView: View {
    let entry: QuizEntry
    var body: some View {
        if let w = entry.word {
            HStack(spacing: 12) {
                VStack(spacing: 6) {
                    Image("Sardi").resizable().scaledToFit().frame(width: 64)
                    Text(w.fr)
                        .font(rounded(18, .bold))
                        .foregroundStyle(Color.falaInk)
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.6)
                }
                .frame(width: 112)
                VStack(spacing: 7) {
                    ForEach(entry.choices, id: \.self) { ChoiceButton(entry: entry, choice: $0, size: 15) }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            EmptyStateView()
        }
    }
}

/// Écran de verrouillage : le mot, puis 2 traductions côte à côte (monochrome).
struct QuizRectangularView: View {
    let entry: QuizEntry
    var body: some View {
        if let w = entry.word {
            VStack(alignment: .leading, spacing: 3) {
                Text(w.fr)
                    .font(rounded(15, .bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                HStack(spacing: 5) {
                    ForEach(entry.choices, id: \.self) { c in
                        let answered = entry.chosen != nil
                        let right = c == w.pt
                        let picked = c == entry.chosen
                        let label = HStack(spacing: 2) {
                            if answered && right { Image(systemName: "checkmark") }
                            if answered && picked && !right { Image(systemName: "xmark") }
                            Text(c).lineLimit(1).minimumScaleFactor(0.5)
                        }
                        .font(rounded(13, .semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 3)
                        .background(Capsule().fill(.white.opacity(answered && right ? 0.45 : 0.2)))
                        .opacity(answered && !right && !picked ? 0.5 : 1)
                        if answered {
                            label.widgetAccentable(right)
                        } else {
                            Button(intent: AnswerQuizIntent(position: entry.position, chosen: c)) { label }.buttonStyle(.plain)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Text("Ouvre Fala").font(rounded(15, .semibold))
        }
    }
}

struct QuizWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: QuizEntry

    var body: some View {
        content
            .widgetURL(FalaShared.openURL(for: entry.word?.id))
            .containerBackground(for: .widget) {
                if family == .accessoryRectangular { Color.clear } else { Color.falaBg }
            }
    }

    @ViewBuilder var content: some View {
        switch family {
        case .systemMedium: QuizMediumView(entry: entry)
        case .accessoryRectangular: QuizRectangularView(entry: entry)
        default: QuizSmallView(entry: entry)
        }
    }
}

struct QuizWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: FalaShared.quizKind, provider: QuizProvider()) { entry in
            QuizWidgetView(entry: entry)
        }
        .configurationDisplayName("Quiz des mots difficiles")
        .description("Touche la bonne traduction.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
