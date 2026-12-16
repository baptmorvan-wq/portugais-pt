import Capacitor
import Foundation
import UserNotifications

/// Notifications locales de Fala : programmées sur le téléphone, sans serveur ni compte Apple payant.
/// Le calcul (quoi, quand) est fait côté page web (src/core/notifications.ts) ; ici on ne fait que programmer.
/// - `status` / `request` : autorisation iOS.
/// - `schedule` : programme une liste (en remplaçant celle d'avant si `replace`).
/// - Toucher une notification de mot ouvre la mini-révision des mots difficiles sur ce mot
///   (même chemin que le widget : fala://mots-difficiles?mot=ID).
@objc(FalaNotifPlugin)
public class FalaNotifPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FalaNotifPlugin"
    public let jsName = "FalaNotif"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "schedule", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelAll", returnType: CAPPluginReturnPromise),
    ]

    static let prefix = "fala."
    private let center = UNUserNotificationCenter.current()

    @objc func status(_ call: CAPPluginCall) {
        center.getNotificationSettings { s in
            let state: String
            switch s.authorizationStatus {
            case .authorized, .provisional, .ephemeral: state = "granted"
            case .denied: state = "denied"
            default: state = "prompt"
            }
            call.resolve(["state": state])
        }
    }

    @objc func request(_ call: CAPPluginCall) {
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            call.resolve(["granted": granted])
        }
    }

    @objc func cancelAll(_ call: CAPPluginCall) {
        removeOurs { call.resolve() }
    }

    @objc func schedule(_ call: CAPPluginCall) {
        let raw = call.getArray("items") ?? []
        let replace = call.getBool("replace") ?? true
        let add = {
            var count = 0
            for v in raw {
                guard let o = v as? JSObject, let id = (o["id"] as? NSNumber)?.intValue,
                      let ms = (o["at"] as? NSNumber)?.doubleValue,
                      let title = o["title"] as? String, let body = o["body"] as? String else { continue }
                let content = UNMutableNotificationContent()
                content.title = title
                content.body = body
                content.sound = .default
                content.threadIdentifier = "fala"
                var info: [String: Any] = [:]
                if let url = o["url"] as? String { info["url"] = url }
                // Exemple demandé dans les Réglages : affiché même si Fala est ouverte.
                if o["foreground"] as? Bool == true { info["foreground"] = true }
                content.userInfo = info
                if let image = o["image"] as? String, let a = Self.attachment(named: image) { content.attachments = [a] }
                let date = Date(timeIntervalSince1970: ms / 1000)
                let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
                let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
                self.center.add(UNNotificationRequest(identifier: Self.prefix + String(id), content: content, trigger: trigger))
                count += 1
            }
            call.resolve(["count": count])
        }
        if replace { removeOurs(then: add) } else { add() }
    }

    private func removeOurs(then done: @escaping () -> Void) {
        center.getPendingNotificationRequests { reqs in
            let ids = reqs.map(\.identifier).filter { $0.hasPrefix(Self.prefix) }
            self.center.removePendingNotificationRequests(withIdentifiers: ids)
            done()
        }
    }

    /// Image de Sardi jointe à la notification (public/notif/NOM.png dans l'app).
    /// iOS déplace le fichier joint : on en donne une copie.
    static func attachment(named name: String) -> UNNotificationAttachment? {
        guard name.allSatisfy({ $0.isLetter || $0 == "-" }),
              let src = Bundle.main.resourceURL?.appendingPathComponent("public/notif/\(name).png"),
              FileManager.default.fileExists(atPath: src.path) else { return nil }
        let dst = FileManager.default.temporaryDirectory.appendingPathComponent("\(name)-\(UUID().uuidString).png")
        do {
            try FileManager.default.copyItem(at: src, to: dst)
            return try UNNotificationAttachment(identifier: name, url: dst, options: nil)
        } catch {
            return nil
        }
    }
}

/// Reçoit les notifications touchées (et celles qui arrivent quand Fala est ouverte : rien à afficher).
final class FalaNotifDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = FalaNotifDelegate()

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        // Fala est déjà à l'écran : pas de bandeau par-dessus la leçon (sauf l'exemple des Réglages).
        let sample = notification.request.content.userInfo["foreground"] as? Bool == true
        completionHandler(sample ? [.banner, .sound] : [])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        if let s = response.notification.request.content.userInfo["url"] as? String, let url = URL(string: s) {
            DispatchQueue.main.async { _ = FalaWidgetPlugin.handle(url: url) }
        }
        completionHandler()
    }
}
