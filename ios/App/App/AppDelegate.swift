import AVFoundation
import Capacitor
import CoreHaptics
import UIKit

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        AudioSessionKeeper.shared.start()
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

    @objc private func becameActive() {
        let session = AVAudioSession.sharedInstance()
        if session.category != .playAndRecord {
            try? session.setCategory(.playback, mode: .default, options: [])
        }
        try? session.setActive(true)
    }

    @objc private func routeChanged(_ note: Notification) {
        DispatchQueue.main.async { self.preferSpeaker() }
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

// MARK: - Vibrations sur mesure (Core Haptics)

/// Un coup : instant (s), intensité et « sécheresse » (0 = sourd et rond, 1 = sec et net).
private struct Tap {
    let t: Double
    let i: Float
    let s: Float
}

/// Une vibration continue : `fade` = elle s'éteint doucement (fin de jingle), sinon un bourdonnement franc.
private struct Swell {
    let t: Double
    let d: Double
    let i: Float
    let s: Float
    var fade = true
}

/// Motifs calés sur les sons de Fala (public/sfx), à l'instant près des attaques de chaque son.
/// Franc et bien ressenti, façon Duolingo : les moments forts vont jusqu'à l'intensité maximale.
private let patterns: [String: (taps: [Tap], swells: [Swell])] = [
    // Bonne réponse : « ti-ding », deux tapes nettes qui montent, sur les deux notes du son.
    "correct": ([Tap(t: 0.0, i: 0.75, s: 0.55), Tap(t: 0.1, i: 1.0, s: 0.75)], []),
    // Réponse presque juste : une tape franche puis un écho, sur les deux notes.
    "almost": ([Tap(t: 0.0, i: 0.7, s: 0.45), Tap(t: 0.26, i: 0.5, s: 0.35)], []),
    // Erreur : « toum toum », deux coups lourds et sourds avec un bref grondement.
    "wrong": ([Tap(t: 0.0, i: 1.0, s: 0.15), Tap(t: 0.07, i: 1.0, s: 0.1)],
              [Swell(t: 0.0, d: 0.05, i: 0.7, s: 0.05, fade: false),
               Swell(t: 0.07, d: 0.09, i: 0.8, s: 0.05, fade: false)]),
    // Mauvaise paire (Associer) : un seul « toum » sourd, plus court que l'erreur.
    "mismatch": ([Tap(t: 0.0, i: 0.9, s: 0.15)], [Swell(t: 0.0, d: 0.06, i: 0.6, s: 0.05, fade: false)]),
    // Question suivante : une tape légère sur le souffle.
    "next": ([Tap(t: 0.05, i: 0.5, s: 0.65)], []),
    // Toucher d'un bouton : un tic sec, comme un vrai bouton.
    "tap": ([Tap(t: 0.0, i: 0.55, s: 0.9)], []),
    // Nouveau mot : frémissement qui monte, puis une tape nette quand l'étiquette surgit.
    "newword": ([Tap(t: 0.0, i: 0.4, s: 0.5), Tap(t: 0.1, i: 0.6, s: 0.55), Tap(t: 0.22, i: 0.95, s: 0.6)], []),
    // Paire trouvée : une goutte nette, sur l'attaque du son.
    "pair": ([Tap(t: 0.03, i: 0.85, s: 0.8)], []),
    // Série (3, 5, 10 d'affilée) : quatre tapes qui montent, sur les quatre notes, la dernière au max.
    "combo": ([Tap(t: 0.0, i: 0.55, s: 0.5), Tap(t: 0.18, i: 0.7, s: 0.55),
               Tap(t: 0.36, i: 0.85, s: 0.6), Tap(t: 0.56, i: 1.0, s: 0.7)],
              [Swell(t: 0.56, d: 0.3, i: 0.5, s: 0.3)]),
    // Fin de séance : le jingle monte, puis le gros accord vers 0,74 s, tenu et qui s'éteint.
    "complete": ([Tap(t: 0.0, i: 0.35, s: 0.3), Tap(t: 0.25, i: 0.45, s: 0.3),
                  Tap(t: 0.5, i: 0.55, s: 0.35), Tap(t: 0.74, i: 1.0, s: 0.45)],
                 [Swell(t: 0.74, d: 0.8, i: 0.65, s: 0.2)]),
    // Objectif du jour atteint : montée rapide et accord plein.
    "goal": ([Tap(t: 0.1, i: 0.6, s: 0.4), Tap(t: 0.2, i: 1.0, s: 0.5)],
             [Swell(t: 0.2, d: 0.7, i: 0.7, s: 0.2)]),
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
        var curves: [CHHapticParameterCurve] = []
        for w in p.swells {
            events.append(CHHapticEvent(eventType: .hapticContinuous, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: w.i),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: w.s),
            ], relativeTime: w.t, duration: w.d))
            // Extinction progressive : agréable, pas un bourdonnement.
            guard w.fade else { continue }
            curves.append(CHHapticParameterCurve(parameterID: .hapticIntensityControl, controlPoints: [
                .init(relativeTime: 0, value: 1),
                .init(relativeTime: w.d * 0.3, value: 0.6),
                .init(relativeTime: w.d, value: 0),
            ], relativeTime: w.t))
        }
        do {
            let pattern = try CHHapticPattern(events: events, parameterCurves: curves)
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
        case "complete", "goal", "combo": UINotificationFeedbackGenerator().notificationOccurred(.success)
        case "tap", "next": UIImpactFeedbackGenerator(style: .rigid).impactOccurred()
        default: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        }
    }
}
