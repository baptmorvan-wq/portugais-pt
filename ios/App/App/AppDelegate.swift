import AVFoundation
import Capacitor
import CoreHaptics
import UIKit
import UserNotifications

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        AudioSessionKeeper.shared.start()
        // Notifications de Fala touchées (à régler avant la fin du lancement pour ne pas rater celle qui ouvre l'app).
        UNUserNotificationCenter.current().delegate = FalaNotifDelegate.shared
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}

/// Session audio de Fala (app native uniquement).
/// - Lecture : catégorie « playback », donc les voix et les sons passent même avec l'iPhone en mode
///   silencieux (dans la PWA, Safari les coupait).
/// - Micro : quand la page passe en enregistrement (« play and record »), la sortie part sur le
///   haut-parleur du bas et non sur l'écouteur du haut (le son « au fond de la pièce »).
final class AudioSessionKeeper {
    static let shared = AudioSessionKeeper()
    private var fixing = false
    /// La page écoute le micro (signalé par src/platform/mic.ts). Hors écoute, la session doit rester
    /// en « lecture » : WebKit la repasse parfois en mode « appel » en pleine voix, longtemps après le
    /// micro (son de téléphone, volume à part : retours de Baptiste, 18/12).
    private(set) var pageCapturing = false

    func start() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [])
        // Le micro reste parfois ouvert : sans ça, iOS coupe les vibrations pendant l'enregistrement.
        try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
        try? session.setActive(true)
        NotificationCenter.default.addObserver(
            self, selector: #selector(routeChanged(_:)),
            name: AVAudioSession.routeChangeNotification, object: nil)
        NotificationCenter.default.addObserver(
            self, selector: #selector(becameActive),
            name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    /// Appelé par la page au début et à la fin de chaque écoute.
    func setPageCapturing(_ on: Bool) {
        pageCapturing = on
        guard !on else { return }
        // WebKit met un moment à lâcher le micro : lecture remise tout de suite, puis vérifiée.
        toPlayback()
        guardPlayback(after: 0.4)
        guardPlayback(after: 1.2)
    }

    /// Remet la session en « lecture » si rien n'écoute. Vrai si elle était encore en mode appel.
    @discardableResult
    func toPlayback() -> Bool {
        guard !pageCapturing else { return false }
        let session = AVAudioSession.sharedInstance()
        let changed = session.category != .playback || session.mode != .default
        if changed {
            try? session.setCategory(.playback, mode: .default, options: [])
        }
        try? session.setActive(true)
        return changed
    }

    private func guardPlayback(after delay: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self, !self.pageCapturing else { return }
            if AVAudioSession.sharedInstance().category == .playAndRecord { self.toPlayback() }
        }
    }

    @objc private func becameActive() {
        if pageCapturing {
            try? AVAudioSession.sharedInstance().setActive(true)
        } else {
            toPlayback()
        }
    }

    @objc private func routeChanged(_ note: Notification) {
        DispatchQueue.main.async {
            if self.pageCapturing {
                self.preferSpeaker()
            } else if AVAudioSession.sharedInstance().category == .playAndRecord {
                // Mode appel alors que rien n'écoute : on laisse un instant à une écoute qui
                // démarrerait juste (elle le signale aussitôt), puis on rend la lecture normale.
                self.guardPlayback(after: 0.3)
            }
        }
    }

    private func preferSpeaker() {
        guard !fixing else { return }
        let session = AVAudioSession.sharedInstance()
        guard session.category == .playAndRecord else { return }
        fixing = true
        defer { fixing = false }
        var options = session.categoryOptions
        if !options.contains(.defaultToSpeaker) {
            options.insert(.defaultToSpeaker)
            options.insert(.allowBluetoothA2DP)
            try? session.setCategory(.playAndRecord, mode: session.mode, options: options)
        }
        // Écouteurs ou casque branchés : on les laisse. Sinon, haut-parleur.
        let outputs = session.currentRoute.outputs.map { $0.portType }
        if outputs.contains(.builtInReceiver) {
            try? session.overrideOutputAudioPort(.speaker)
        }
    }
}

/// Réglages de la session audio demandés par la page (src/platform/mic.ts) : début et fin d'écoute,
/// retour en « lecture » avant une voix. Pendant une écoute, iOS traite l'audio comme un appel.
@objc(FalaAudioPlugin)
public class FalaAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FalaAudioPlugin"
    public let jsName = "FalaAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "playback", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capturing", returnType: CAPPluginReturnPromise),
    ]

    @objc func playback(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["changed": AudioSessionKeeper.shared.toPlayback()])
        }
    }

    @objc func capturing(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            AudioSessionKeeper.shared.setPageCapturing(on)
            call.resolve()
        }
    }
}

// MARK: - Vibrations sur mesure (Core Haptics)

/// Un coup : instant (s), intensité et « sécheresse » (0 = sourd et rond, 1 = sec et net).
private struct Tap {
    let t: Double
    let i: Float
    let s: Float
}

/// Forme d'une vibration continue : qui s'éteint, plate (bourdonnement franc) ou qui monte (élan).
private enum Shape { case fade, flat, rise }

/// Une vibration continue, qui donne de la matière entre les coups.
private struct Swell {
    let t: Double
    let d: Double
    let i: Float
    let s: Float
    var shape: Shape = .fade
}

/// Motifs calés sur les sons de Fala (public/sfx), à l'instant près des attaques de chaque son.
/// Franc et bien ressenti, façon Duolingo : de vrais motifs (élan, coups, écho, scintillement),
/// pas un simple bip. Seul le tic des boutons reste un coup unique, comme un vrai bouton.
private let patterns: [String: (taps: [Tap], swells: [Swell])] = [
    // Bonne réponse : petit élan, « ti-ding » sur les deux notes, puis un scintillement.
    "correct": ([Tap(t: 0.0, i: 0.7, s: 0.55), Tap(t: 0.1, i: 1.0, s: 0.8), Tap(t: 0.17, i: 0.45, s: 1.0)],
                [Swell(t: 0.0, d: 0.1, i: 0.45, s: 0.4, shape: .rise)]),
    // Réponse presque juste : une tape franche qui résonne, puis un écho qui s'éloigne.
    "almost": ([Tap(t: 0.0, i: 0.7, s: 0.45), Tap(t: 0.26, i: 0.5, s: 0.35), Tap(t: 0.34, i: 0.3, s: 0.3)],
               [Swell(t: 0.0, d: 0.14, i: 0.35, s: 0.2)]),
    // Erreur : « toum toum », deux coups lourds avec grondement, puis une traîne qui s'éteint.
    "wrong": ([Tap(t: 0.0, i: 1.0, s: 0.15), Tap(t: 0.07, i: 1.0, s: 0.1)],
              [Swell(t: 0.0, d: 0.05, i: 0.7, s: 0.05, shape: .flat),
               Swell(t: 0.07, d: 0.09, i: 0.8, s: 0.05, shape: .flat),
               Swell(t: 0.16, d: 0.16, i: 0.45, s: 0.05)]),
    // Mauvaise paire (Associer) : « tu-tum » sourd et bref, plus léger que l'erreur.
    "mismatch": ([Tap(t: 0.0, i: 0.85, s: 0.2), Tap(t: 0.06, i: 0.75, s: 0.1)],
                 [Swell(t: 0.0, d: 0.1, i: 0.5, s: 0.05, shape: .flat)]),
    // Question suivante : un glissé qui monte et se pose d'une tape, comme une carte qu'on pousse.
    "next": ([Tap(t: 0.07, i: 0.6, s: 0.7)], [Swell(t: 0.0, d: 0.07, i: 0.45, s: 0.5, shape: .rise)]),
    // Toucher d'un bouton : un tic sec, comme un vrai bouton.
    "tap": ([Tap(t: 0.0, i: 0.55, s: 0.9)], []),
    // Nouveau mot : frémissement qui monte, tape nette quand l'étiquette surgit, puis elle résonne.
    "newword": ([Tap(t: 0.0, i: 0.4, s: 0.5), Tap(t: 0.1, i: 0.6, s: 0.55), Tap(t: 0.22, i: 1.0, s: 0.65)],
                [Swell(t: 0.0, d: 0.22, i: 0.5, s: 0.4, shape: .rise), Swell(t: 0.22, d: 0.2, i: 0.4, s: 0.3)]),
    // Paire trouvée : une goutte nette qui rebondit et tinte.
    "pair": ([Tap(t: 0.03, i: 0.9, s: 0.8), Tap(t: 0.1, i: 0.4, s: 0.95)],
             [Swell(t: 0.03, d: 0.14, i: 0.3, s: 0.9)]),
    // Série (3, 5, 10 d'affilée) : quatre tapes qui montent sur les quatre notes, la dernière au max et tenue.
    "combo": ([Tap(t: 0.0, i: 0.55, s: 0.5), Tap(t: 0.18, i: 0.7, s: 0.55),
               Tap(t: 0.36, i: 0.85, s: 0.6), Tap(t: 0.56, i: 1.0, s: 0.75), Tap(t: 0.66, i: 0.45, s: 1.0)],
              [Swell(t: 0.36, d: 0.2, i: 0.4, s: 0.4, shape: .rise), Swell(t: 0.56, d: 0.35, i: 0.55, s: 0.3)]),
    // Fin de séance : le jingle monte, un élan grandit jusqu'au gros accord (0,74 s), tenu, puis des scintillements.
    "complete": ([Tap(t: 0.0, i: 0.35, s: 0.3), Tap(t: 0.25, i: 0.45, s: 0.3), Tap(t: 0.5, i: 0.55, s: 0.35),
                  Tap(t: 0.74, i: 1.0, s: 0.45), Tap(t: 0.92, i: 0.5, s: 0.95), Tap(t: 1.06, i: 0.35, s: 1.0)],
                 [Swell(t: 0.5, d: 0.24, i: 0.5, s: 0.3, shape: .rise), Swell(t: 0.74, d: 0.8, i: 0.7, s: 0.2)]),
    // Objectif du jour atteint : élan rapide, accord plein, puis scintillements.
    "goal": ([Tap(t: 0.1, i: 0.6, s: 0.4), Tap(t: 0.2, i: 1.0, s: 0.5), Tap(t: 0.38, i: 0.5, s: 0.95), Tap(t: 0.5, i: 0.35, s: 1.0)],
             [Swell(t: 0.0, d: 0.2, i: 0.55, s: 0.35, shape: .rise), Swell(t: 0.2, d: 0.7, i: 0.7, s: 0.2)]),
    // Série prolongée (calée sur public/sfx/streak.mp3 et StreakCelebration.tsx) : la mèche couve
    // (tapes qui accélèrent sur un souffle qui monte), la flamme prend à 0,7 s (coup plein + grondement
    // chaud qui s'éteint), le chiffre roule (0,82 s), le jour se coche dans la semaine (1,05 s).
    "streak": ([Tap(t: 0.06, i: 0.25, s: 0.3), Tap(t: 0.22, i: 0.32, s: 0.32), Tap(t: 0.35, i: 0.4, s: 0.34),
                Tap(t: 0.45, i: 0.48, s: 0.36), Tap(t: 0.53, i: 0.56, s: 0.38), Tap(t: 0.59, i: 0.64, s: 0.4),
                Tap(t: 0.645, i: 0.72, s: 0.42), Tap(t: 0.7, i: 1.0, s: 0.5),
                Tap(t: 0.82, i: 0.6, s: 0.85), Tap(t: 1.05, i: 0.75, s: 0.7), Tap(t: 1.15, i: 0.35, s: 1.0)],
               [Swell(t: 0.0, d: 0.7, i: 0.4, s: 0.25, shape: .rise), Swell(t: 0.7, d: 0.9, i: 0.7, s: 0.15)]),
]

@objc(FalaHapticsPlugin)
public class FalaHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FalaHapticsPlugin"
    public let jsName = "FalaHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
    ]

    private var engine: CHHapticEngine?
    private let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics

    private func startEngine() -> CHHapticEngine? {
        if let engine { return engine }
        guard supported, let e = try? CHHapticEngine() else { return nil }
        e.playsHapticsOnly = true
        // Moteur gardé chaud : sinon le premier coup après une pause arrive en retard sur le son.
        e.isAutoShutdownEnabled = false
        // iOS arrête le moteur (arrière-plan, appel…) : on le relance au prochain motif.
        e.stoppedHandler = { [weak self] _ in DispatchQueue.main.async { self?.engine = nil } }
        e.resetHandler = { [weak self] in DispatchQueue.main.async { self?.engine = nil } }
        do { try e.start() } catch { return nil }
        engine = e
        return e
    }

    override public func load() {
        // Démarre le moteur dès l'ouverture : la première vibration part pile avec le son.
        DispatchQueue.main.async { _ = self.startEngine() }
    }

    @objc func play(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "correct"
        DispatchQueue.main.async {
            if !self.playPattern(name) { self.fallback(name) }
            call.resolve()
        }
    }

    private func playPattern(_ name: String) -> Bool {
        guard let p = patterns[name], let e = startEngine() else { return false }
        var events: [CHHapticEvent] = p.taps.map {
            CHHapticEvent(eventType: .hapticTransient, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: $0.i),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: $0.s),
            ], relativeTime: $0.t)
        }
        // Les formes sont faites de petits paliers successifs, et non de courbes d'intensité :
        // une courbe agirait sur TOUT le motif (elle étoufferait les coups joués au même moment).
        for w in p.swells {
            let steps = w.shape == .flat ? 1 : max(3, Int(w.d / 0.03))
            for k in 0..<steps {
                let x = (Double(k) + 0.5) / Double(steps)
                let level: Double
                switch w.shape {
                case .flat: level = 1
                case .rise: level = 0.2 + 0.8 * x
                case .fade: level = pow(1 - x, 1.5)
                }
                events.append(CHHapticEvent(eventType: .hapticContinuous, parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: w.i * Float(level)),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: w.s),
                ], relativeTime: w.t + w.d * Double(k) / Double(steps), duration: w.d / Double(steps)))
            }
        }
        do {
            let pattern = try CHHapticPattern(events: events, parameters: [])
            try e.makePlayer(with: pattern).start(atTime: CHHapticTimeImmediate)
            return true
        } catch {
            engine = nil
            return false
        }
    }

    /// iPhone sans Core Haptics : vibrations standard d'iOS.
    private func fallback(_ name: String) {
        switch name {
        case "wrong": UINotificationFeedbackGenerator().notificationOccurred(.error)
        case "mismatch": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
        case "complete", "goal", "combo", "streak": UINotificationFeedbackGenerator().notificationOccurred(.success)
        case "tap", "next": UIImpactFeedbackGenerator(style: .rigid).impactOccurred()
        default: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        }
    }
}
