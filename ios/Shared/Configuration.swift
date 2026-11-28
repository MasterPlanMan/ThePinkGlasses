import Foundation
import Security

struct PinkError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

struct Configuration: Codable {
    let key: String
    let model: String
    let revision: String
    static func validModel(_ value: String) -> Bool {
        value.range(of: "^[a-zA-Z0-9._-]{1,120}$", options: .regularExpression) != nil
    }
}

enum KeyStore {
    private static func query() throws -> [String: Any] {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "PinkKeychainGroup") as? String,
              !group.contains("$("), !group.isEmpty else {
            throw PinkError("Configure a assinatura e o grupo de Keychain nos dois targets do Xcode.")
        }
        return [kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: "PinkGlasses.Gemini",
                kSecAttrAccount as String: "configuration",
                kSecAttrAccessGroup as String: group,
                kSecAttrSynchronizable as String: false]
    }
    static func load() throws -> Configuration? {
        var q = try query()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var value: CFTypeRef?
        let result = SecItemCopyMatching(q as CFDictionary, &value)
        if result == errSecItemNotFound { return nil }
        guard result == errSecSuccess, let data = value as? Data else {
            throw PinkError("Não foi possível acessar o Keychain (\(result)). Desbloqueie o iPhone e confira a assinatura dos targets.")
        }
        return try JSONDecoder().decode(Configuration.self, from: data)
    }
    static func save(key: String, model: String) throws {
        let key = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !key.isEmpty, key.count <= 512, key.rangeOfCharacter(from: .whitespacesAndNewlines.union(.controlCharacters)) == nil, Configuration.validModel(model) else {
            throw PinkError("Informe uma chave e um identificador de modelo válidos.")
        }
        let data = try JSONEncoder().encode(Configuration(key: key, model: model, revision: UUID().uuidString))
        let q = try query()
        let attributes: [String: Any] = [kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var result = SecItemUpdate(q as CFDictionary, attributes as CFDictionary)
        if result == errSecItemNotFound {
            result = SecItemAdd(q.merging(attributes) { _, new in new } as CFDictionary, nil)
        }
        guard result == errSecSuccess else { throw PinkError("Falha ao salvar no Keychain (\(result)). Confira Keychain Sharing nos dois targets.") }
    }
    static func remove() throws {
        let result = SecItemDelete(try query() as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { throw PinkError("Falha ao apagar a chave (\(result)).") }
    }
}
