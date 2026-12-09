import AVFoundation
import Capacitor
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
