import Foundation

/// Données partagées entre Fala et son widget « Mots difficiles » (App Group).
///
/// AltStore réécrit les identifiants à l'installation : il ajoute l'identifiant de l'équipe
/// (compte Apple) au nom de l'app et du groupe. On essaie donc plusieurs noms possibles et on
/// garde le premier qui existe vraiment sur l'iPhone.
enum FalaShared {
    static let baseGroup = "group.io.github.baptmorvanwq.fala"
    static let baseBundle = "io.github.baptmorvanwq.fala"
    static let wordsKey = "widgetWords"
    static let revealedKey = "widgetRevealed"
    static let widgetKind = "FalaMotsDifficiles"
    static let quizKind = "FalaQuiz"
    /// Widget Quiz : combien de mots déjà répondus (fait avancer d'un mot) et dernière réponse.
    static let quizDoneKey = "quizDone"
    static let quizLastKey = "quizLast"
    static let urlScheme = "fala"

    struct Word: Codable, Hashable {
        let id: String
        let fr: String
        let pt: String
        /// Astuce mnémotechnique de Sardi, si elle existe.
        let tip: String?
        /// Mauvaises réponses pour le widget Quiz (autres mots portugais du même genre).
        var wrong: [String]? = nil
    }

    static func groupCandidates() -> [String] {
        var out: [String] = []
        // AltStore inscrit les groupes réellement accordés dans l'Info.plist.
        if let alt = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] { out += alt }
        // App : io.github.baptmorvanwq.fala.EQUIPE ; widget : io.github.baptmorvanwq.fala.EQUIPE.widget
        let id = Bundle.main.bundleIdentifier ?? ""
        if id.hasPrefix(baseBundle + ".") {
            let rest = id.dropFirst(baseBundle.count + 1).split(separator: ".").map(String.init)
            if let team = rest.first, team != "widget" { out.append(baseGroup + "." + team) }
        }
        out.append(baseGroup)
        return out
    }

    static let defaults: UserDefaults? = {
        for g in groupCandidates() where FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: g) != nil {
            return UserDefaults(suiteName: g)
        }
        return nil
    }()

    static func loadWords() -> [Word] {
        guard let data = defaults?.data(forKey: wordsKey) else { return [] }
        return (try? JSONDecoder().decode([Word].self, from: data)) ?? []
    }

    static func saveWords(_ words: [Word]) -> Bool {
        guard let d = defaults, let data = try? JSONEncoder().encode(words) else { return false }
        d.set(data, forKey: wordsKey)
        return true
    }

    // MARK: Rotation : un mot toutes les 2 heures, de 7 h à 23 h

    static let firstHour = 7
    static let slotHours = 2
    static let slotsPerDay = 8 // 7, 9, 11, 13, 15, 17, 19, 21 (le mot de 21 h reste jusqu'au matin)

    /// Début du créneau en cours (avant 7 h : le dernier créneau de la veille).
    static func slotStart(_ date: Date, calendar: Calendar = .current) -> (start: Date, day: Int, slot: Int) {
        var cal = calendar
        cal.timeZone = .current
        let dayStart = cal.startOfDay(for: date)
        let hour = cal.component(.hour, from: date)
        var base = dayStart
        var slot: Int
        if hour < firstHour {
            base = cal.date(byAdding: .day, value: -1, to: dayStart)!
            slot = slotsPerDay - 1
        } else {
            slot = min((hour - firstHour) / slotHours, slotsPerDay - 1)
        }
        let start = cal.date(byAdding: .hour, value: firstHour + slot * slotHours, to: base)!
        let day = cal.dateComponents([.day], from: Date(timeIntervalSince1970: 0), to: base).day ?? 0
        return (start, day, slot)
    }

    /// Créneau suivant.
    static func nextSlot(after date: Date, calendar: Calendar = .current) -> Date {
        let s = slotStart(date, calendar: calendar)
        let hours = s.slot == slotsPerDay - 1 ? 24 - (firstHour + s.slot * slotHours) + firstHour : slotHours
        return calendar.date(byAdding: .hour, value: hours, to: s.start)!
    }

    /// Lien ouvert quand on touche le widget : mini-révision qui commence par ce mot.
    static func openURL(for id: String?) -> URL {
        var c = URLComponents()
        c.scheme = urlScheme
        c.host = "mots-difficiles"
        if let id { c.queryItems = [URLQueryItem(name: "mot", value: id)] }
        return c.url!
    }
}
