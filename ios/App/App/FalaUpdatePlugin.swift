import Capacitor
import CryptoKit
import Foundation

/// Mises à jour de Fala sans réinstaller l'app.
///
/// L'app installée embarque une version complète de la page (dans le paquet de l'app). Une mise à jour
/// ne télécharge que les fichiers qui ont changé depuis cette version ; ils sont rangés dans
/// Library/NoCloud/fala-web/<version>/. Pour chaque fichier demandé par la page, FalaRouter sert
/// la copie mise à jour si elle existe, sinon celle de l'app installée : tout reste hors ligne.
///
/// Sécurité : une version passe d'abord « à l'essai ». Si la page ne confirme pas qu'elle a démarré
/// (ready) avant le lancement suivant, on revient à la version de l'app installée et on note
/// cette version comme cassée pour ne plus la retélécharger.
final class FalaWebOverlay {
    static let shared = FalaWebOverlay()

    private let defaults = UserDefaults.standard
    private let lock = NSLock()
    private let kActive = "falaWeb.active"
    private let kPending = "falaWeb.pending"
    private let kTrial = "falaWeb.trial"
    private let kBinary = "falaWeb.binary"
    private let kBad = "falaWeb.bad"

    let root: URL
    private var _activeDir: URL?
    /// Version abandonnée au lancement parce qu'elle n'avait pas démarré.
    private(set) var rolledBack: String?

    var activeDir: URL? {
        lock.lock(); defer { lock.unlock() }
        return _activeDir
    }

    var active: String? { defaults.string(forKey: kActive) }
    var pending: String? { defaults.string(forKey: kPending) }
    var bad: [String] { defaults.stringArray(forKey: kBad) ?? [] }

    private init() {
        root = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("NoCloud", isDirectory: true)
            .appendingPathComponent("fala-web", isDirectory: true)

        // Nouvelle app installée (AltStore) : elle contient déjà tout, on oublie les mises à jour précédentes.
        let binary = (Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") + "/" +
            (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")
        if defaults.string(forKey: kBinary) != binary {
            try? FileManager.default.removeItem(at: root)
            for k in [kActive, kPending, kTrial, kBad] { defaults.removeObject(forKey: k) }
            defaults.set(binary, forKey: kBinary)
        }

        // La version à l'essai n'a jamais confirmé son démarrage : retour à la version installée.
        if defaults.bool(forKey: kTrial), let v = active {
            rolledBack = v
            defaults.set(Array((bad + [v]).suffix(20)), forKey: kBad)
            defaults.removeObject(forKey: kActive)
        }
        defaults.set(false, forKey: kTrial)

        if pending != nil {
            promotePending()
        } else if let v = active, isComplete(v) {
            _activeDir = dir(v)
        } else {
            defaults.removeObject(forKey: kActive)
        }
        cleanup()
    }

    func dir(_ version: String) -> URL { root.appendingPathComponent(version, isDirectory: true) }

    private func isComplete(_ version: String) -> Bool {
        FileManager.default.fileExists(atPath: dir(version).appendingPathComponent(".complete").path)
    }

    /// Passe la version téléchargée en service (à l'essai). Renvoie true si quelque chose a changé.
    @discardableResult
    func promotePending() -> Bool {
        guard let v = pending else { return false }
        defaults.removeObject(forKey: kPending)
        guard isComplete(v) else { return false }
        lock.lock()
        _activeDir = dir(v)
        lock.unlock()
        defaults.set(v, forKey: kActive)
        defaults.set(true, forKey: kTrial)
        return true
    }

    func confirm() {
        defaults.set(false, forKey: kTrial)
    }

    func setPending(_ version: String) {
        defaults.set(version, forKey: kPending)
    }

    /// Efface les versions qui ne servent plus (ni en service, ni prête).
    func cleanup(except extra: String? = nil) {
        let keep = Set([active, pending, extra].compactMap { $0 })
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: root.path) else { return }
        for n in names where !keep.contains(n) {
            try? FileManager.default.removeItem(at: root.appendingPathComponent(n))
        }
    }
}

/// Sert chaque fichier de la page depuis la mise à jour si elle l'a, sinon depuis l'app installée.
struct FalaRouter: Router {
    var basePath: String = ""

    func route(for path: String) -> String {
        // Sans extension : page de l'app (index.html), comme le routeur de Capacitor.
        let p = URL(fileURLWithPath: path).pathExtension.isEmpty ? "/index.html" : path
        if let dir = FalaWebOverlay.shared.activeDir {
            let f = dir.path + p
            if FileManager.default.fileExists(atPath: f) { return f }
        }
        return basePath + p
    }
}

/// Pont entre la page et les mises à jour.
/// - `info` : version de l'app installée (fiche fala-build.json embarquée), version en service, cassées.
/// - `stage` : télécharge une nouvelle version (fichiers changés) et la prépare pour le prochain lancement.
/// - `apply` : la met en service tout de suite et recharge la page.
/// - `ready` : la page a bien démarré (sinon retour en arrière au lancement suivant).
@objc(FalaUpdatePlugin)
public class FalaUpdatePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FalaUpdatePlugin"
    public let jsName = "FalaUpdate"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "apply", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ready", returnType: CAPPluginReturnPromise),
    ]

    private let overlay = FalaWebOverlay.shared
    private var staging = false

    @objc func info(_ call: CAPPluginCall) {
        var bundled: Any = NSNull()
        if let url = Bundle.main.url(forResource: "fala-build", withExtension: "json", subdirectory: "public"),
           let text = try? String(contentsOf: url, encoding: .utf8) {
            bundled = text
        }
        var activeBuild: Any = NSNull()
        if let d = overlay.activeDir, let text = try? String(contentsOf: d.appendingPathComponent("fala-build.json"), encoding: .utf8) {
            activeBuild = text
        }
        call.resolve([
            "bundled": bundled,
            "active": overlay.active ?? NSNull(),
            "activeBuild": activeBuild,
            "pending": overlay.pending ?? NSNull(),
            "bad": overlay.bad,
            "rolledBack": overlay.rolledBack ?? NSNull(),
        ])
    }

    @objc func ready(_ call: CAPPluginCall) {
        overlay.confirm()
        call.resolve()
    }

    @objc func apply(_ call: CAPPluginCall) {
        guard overlay.promotePending() else {
            call.resolve(["applied": false])
            return
        }
        call.resolve(["applied": true])
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
            self?.bridge?.webView?.reload()
        }
    }

    /// files : [{ p: chemin, h: empreinte, u: adresse }] ; keep : chemins à reprendre de la version en service.
    @objc func stage(_ call: CAPPluginCall) {
        guard let version = call.getString("version"), !version.isEmpty, !version.contains("/"), !version.contains("..") else {
            call.reject("version manquante")
            return
        }
        if staging {
            call.reject("déjà en cours")
            return
        }
        let files: [(p: String, h: String, u: String)] = (call.getArray("files") ?? []).compactMap { v in
            guard let o = v as? JSObject, let p = o["p"] as? String, let h = o["h"] as? String, let u = o["u"] as? String else { return nil }
            return (p, h, u)
        }
        let keep = (call.getArray("keep") ?? []).compactMap { $0 as? String }
        staging = true
        Task.detached { [weak self] in
            guard let self else { return }
            do {
                try await self.download(version: version, files: files, keep: keep)
                self.staging = false
                call.resolve(["ok": true])
            } catch {
                self.staging = false
                call.reject("téléchargement : \(error.localizedDescription)")
            }
        }
    }

    private static func fetch(_ f: (p: String, h: String, u: String), session: URLSession, into tmp: URL) async throws {
        guard let url = URL(string: f.u) else { throw URLError(.badURL) }
        var lastError: Error = URLError(.unknown)
        for attempt in 0..<3 {
            if attempt > 0 { try await Task.sleep(nanoseconds: UInt64(attempt) * 800_000_000) }
            do {
                let (data, resp) = try await session.data(from: url)
                guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                let hash = Insecure.SHA1.hash(data: data).map { String(format: "%02x", $0) }.joined()
                guard hash.hasPrefix(f.h) else { throw URLError(.cannotDecodeContentData) }
                let to = tmp.appendingPathComponent(f.p)
                try FileManager.default.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: to, options: .atomic)
                return
            } catch {
                lastError = error
            }
        }
        throw lastError
    }

    private static func safe(_ p: String) -> Bool {
        !p.isEmpty && !p.hasPrefix("/") && !p.split(separator: "/").contains("..")
    }

    private func download(version: String, files: [(p: String, h: String, u: String)], keep: [String]) async throws {
        let fm = FileManager.default
        let tmp = overlay.root.appendingPathComponent(".tmp-" + version, isDirectory: true)
        try? fm.removeItem(at: tmp)
        try fm.createDirectory(at: tmp, withIntermediateDirectories: true)

        // Fichiers inchangés depuis la version en service : simple copie sur le téléphone.
        if let current = overlay.activeDir {
            for p in keep where Self.safe(p) {
                let to = tmp.appendingPathComponent(p)
                try fm.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                try fm.copyItem(at: current.appendingPathComponent(p), to: to)
            }
        }

        let config = URLSessionConfiguration.default
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 30
        let session = URLSession(configuration: config)
        defer { session.finishTasksAndInvalidate() }

        // 6 téléchargements à la fois, 3 essais par fichier, empreinte vérifiée.
        var pending = files.filter { Self.safe($0.p) }.makeIterator()
        try await withThrowingTaskGroup(of: Void.self) { group in
            for _ in 0..<6 {
                guard let f = pending.next() else { break }
                group.addTask { try await Self.fetch(f, session: session, into: tmp) }
            }
            while try await group.next() != nil {
                if let f = pending.next() {
                    group.addTask { try await Self.fetch(f, session: session, into: tmp) }
                }
            }
        }

        try Data().write(to: tmp.appendingPathComponent(".complete"))
        let final = overlay.dir(version)
        if version != overlay.active {
            try? fm.removeItem(at: final)
            try fm.moveItem(at: tmp, to: final)
            overlay.setPending(version)
            overlay.cleanup()
        } else {
            try? fm.removeItem(at: tmp)
        }
    }
}
