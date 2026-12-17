import Capacitor
import Foundation
import Security

/// Copie des progrès de Fala dans le trousseau d'iOS.
/// Le trousseau n'est pas vidé quand l'app est supprimée : après une réinstallation (même identifiant Apple),
/// Fala retrouve la copie et propose de tout remettre. Le contenu est découpé en morceaux par la page.
@objc(FalaBackupPlugin)
public class FalaBackupPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FalaBackupPlugin"
    public let jsName = "FalaBackup"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]

    static let service = "io.github.baptmorvanwq.fala.sauvegarde"

    private func query(_ key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.service,
            kSecAttrAccount as String: key,
        ]
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let value = call.getString("value") else {
            call.reject("key et value obligatoires")
            return
        }
        let attrs: [String: Any] = [
            kSecValueData as String: Data(value.utf8),
            // Lisible dès le premier déverrouillage ; suit aussi les sauvegardes chiffrées de l'iPhone.
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
        ]
        var status = SecItemUpdate(query(key) as CFDictionary, attrs as CFDictionary)
        if status == errSecItemNotFound {
            let add = query(key).merging(attrs) { $1 }
            status = SecItemAdd(add as CFDictionary, nil)
        }
        if status == errSecSuccess {
            call.resolve(["ok": true])
        } else {
            call.reject("trousseau \(status)")
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("key obligatoire")
            return
        }
        var q = query(key)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &out)
        if status == errSecSuccess, let data = out as? Data, let text = String(data: data, encoding: .utf8) {
            call.resolve(["value": text])
        } else if status == errSecItemNotFound {
            call.resolve(["value": NSNull()])
        } else {
            call.reject("trousseau \(status)")
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("key obligatoire")
            return
        }
        let status = SecItemDelete(query(key) as CFDictionary)
        call.resolve(["ok": status == errSecSuccess || status == errSecItemNotFound])
    }
}
