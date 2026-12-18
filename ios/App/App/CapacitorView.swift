import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        FalaBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Ajoute les plugins propres à Fala (vibrations sur mesure, volume constant des voix, widget des mots difficiles, notifications, mises à jour, sauvegarde dans le trousseau).
class FalaBridgeViewController: CAPBridgeViewController {
    /// Sert la page depuis la dernière mise à jour téléchargée, sinon depuis l'app installée.
    override open func router() -> Router {
        _ = FalaWebOverlay.shared
        return FalaRouter()
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FalaUpdatePlugin())
        bridge?.registerPluginInstance(FalaHapticsPlugin())
        bridge?.registerPluginInstance(FalaAudioPlugin())
        bridge?.registerPluginInstance(FalaWidgetPlugin())
        bridge?.registerPluginInstance(FalaNotifPlugin())
        bridge?.registerPluginInstance(FalaBackupPlugin())
    }
}
