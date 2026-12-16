import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        FalaBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Ajoute les plugins propres à Fala (vibrations sur mesure, widget des mots difficiles, notifications, sauvegarde dans le trousseau).
class FalaBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FalaHapticsPlugin())
        bridge?.registerPluginInstance(FalaWidgetPlugin())
        bridge?.registerPluginInstance(FalaNotifPlugin())
        bridge?.registerPluginInstance(FalaBackupPlugin())
    }
}
