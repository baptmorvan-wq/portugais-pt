import Capacitor
import Foundation
import WidgetKit

/// Pont entre Fala (page web) et le widget « Mots difficiles ».
/// - `setWords` : Fala donne la liste des mots à afficher ; le widget est redessiné.
/// - `takePending` : mot touché sur le widget, à ouvrir (une seule fois).
@objc(FalaWidgetPlugin)
public class FalaWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FalaWidgetPlugin"
    public let jsName = "FalaWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setWords", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takePending", returnType: CAPPluginReturnPromise),
    ]

    static let openNotification = Notification.Name("FalaWidgetOpen")
    /// Mot touché sur le widget, en attente que la page le prenne (« __all__ » = liste sans mot précis).
    static var pending: String?

    /// Appelé quand iOS ouvre fala://mots-difficiles?mot=ID. Renvoie false pour un autre lien.
    static func handle(url: URL) -> Bool {
        guard url.scheme == FalaShared.urlScheme, url.host == "mots-difficiles" else { return false }
        let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "mot" }?.value
        pending = id ?? "__all__"
        NotificationCenter.default.post(name: openNotification, object: nil)
        return true
    }

    override public func load() {
        NotificationCenter.default.addObserver(forName: Self.openNotification, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("open", data: [:], retainUntilConsumed: true)
        }
    }

    @objc func setWords(_ call: CAPPluginCall) {
        let raw = call.getArray("words") ?? []
        let words: [FalaShared.Word] = raw.compactMap { v in
            guard let o = v as? JSObject, let id = o["id"] as? String, let fr = o["fr"] as? String, let pt = o["pt"] as? String else { return nil }
            return FalaShared.Word(id: id, fr: fr, pt: pt, tip: o["tip"] as? String, wrong: (o["wrong"] as? JSArray)?.compactMap { $0 as? String })
        }
        let changed = FalaShared.loadWords() != words
        let ok = changed ? FalaShared.saveWords(words) : FalaShared.defaults != nil
        if changed {
            WidgetCenter.shared.reloadTimelines(ofKind: FalaShared.widgetKind)
            WidgetCenter.shared.reloadTimelines(ofKind: FalaShared.quizKind)
        }
        call.resolve(["ok": ok, "changed": changed])
    }

    @objc func takePending(_ call: CAPPluginCall) {
        let id = Self.pending
        Self.pending = nil
        call.resolve(["id": id ?? NSNull()])
    }
}
