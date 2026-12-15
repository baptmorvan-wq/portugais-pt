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

/// Une vibration continue qui s'éteint doucement (pour accompagner la fin d'un jingle).
private struct Swell {
    let t: Double
    let d: Double
    let i: Float
    let s: Float
}

/// Motifs calés sur les sons de Fala (public/sfx). Volontairement doux : jamais d'intensité 1.
private let patterns: [String: (taps: [Tap], swells: [Swell])] = [
    // Bonne réponse : une petite tape nette, avec le « ding ».
    "correct": ([Tap(t: 0.03, i: 0.55, s: 0.45)], []),
    // Réponse presque juste : une tape douce puis un écho.
    "almost": ([Tap(t: 0.0, i: 0.45, s: 0.4), Tap(t: 0.26, i: 0.28, s: 0.3)], []),
    // Erreur : « toum toum », deux coups sourds.
    "wrong": ([Tap(t: 0.0, i: 0.7, s: 0.12), Tap(t: 0.11, i: 0.85, s: 0.1)], []),
    // Question suivante : un effleurement.
    "next": ([Tap(t: 0.05, i: 0.3, s: 0.6)], []),
    // Nouveau mot : petit frémissement qui monte, puis une tape quand l'étiquette surgit.
    "newword": ([Tap(t: 0.0, i: 0.25, s: 0.5), Tap(t: 0.1, i: 0.35, s: 0.5), Tap(t: 0.22, i: 0.6, s: 0.55)], []),
    // Paire trouvée : petite goutte.
    "pair": ([Tap(t: 0.0, i: 0.45, s: 0.7)], []),
    // Série (3, 5, 10 d'affilée) : quatre tapes qui montent, sur les quatre notes.
    "combo": ([Tap(t: 0.0, i: 0.35, s: 0.45), Tap(t: 0.18, i: 0.45, s: 0.5),
               Tap(t: 0.36, i: 0.55, s: 0.55), Tap(t: 0.56, i: 0.75, s: 0.6)], []),
    // Fin de séance : le jingle monte doucement, puis le gros accord vers 0,76 s.
    "complete": ([Tap(t: 0.0, i: 0.22, s: 0.3), Tap(t: 0.25, i: 0.28, s: 0.3),
                  Tap(t: 0.5, i: 0.34, s: 0.3), Tap(t: 0.76, i: 0.75, s: 0.35)],
                 [Swell(t: 0.76, d: 0.7, i: 0.4, s: 0.15)]),
    // Objectif du jour atteint : montée rapide et accord plein.
    "goal": ([Tap(t: 0.1, i: 0.4, s: 0.4), Tap(t: 0.22, i: 0.8, s: 0.4)],
             [Swell(t: 0.22, d: 0.6, i: 0.45, s: 0.15)]),
    // Série prolongée : la mèche couve (tapes qui accélèrent et montent), la flamme prend à 0,7 s
    // (coup franc + grondement chaud qui s'éteint), le chiffre roule (0,82 s), le jour se coche (1,05 s).
    "streak": ([Tap(t: 0.06, i: 0.16, s: 0.3), Tap(t: 0.22, i: 0.2, s: 0.32), Tap(t: 0.35, i: 0.25, s: 0.34),
                Tap(t: 0.45, i: 0.3, s: 0.36), Tap(t: 0.53, i: 0.35, s: 0.38), Tap(t: 0.59, i: 0.4, s: 0.4),
                Tap(t: 0.645, i: 0.46, s: 0.42), Tap(t: 0.7, i: 0.95, s: 0.45),
                Tap(t: 0.82, i: 0.45, s: 0.7), Tap(t: 1.05, i: 0.55, s: 0.6)],
               [Swell(t: 0.7, d: 0.9, i: 0.5, s: 0.12)]),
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
        e.isAutoShutdownEnabled = true
        // iOS arrête le moteur (arrière-plan, appel…) : on le relance au prochain motif.
        e.stoppedHandler = { [weak self] _ in DispatchQueue.main.async { self?.engine = nil } }
        e.resetHandler = { [weak self] in DispatchQueue.main.async { self?.engine = nil } }
        do { try e.start() } catch { return nil }
        engine = e
        return e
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
        case "complete", "goal", "combo", "streak": UINotificationFeedbackGenerator().notificationOccurred(.success)
        case "next", "pair": UISelectionFeedbackGenerator().selectionChanged()
        default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }
}
