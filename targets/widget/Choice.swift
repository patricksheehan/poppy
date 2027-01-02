import Foundation
import Security

/// Which modes and times to show. The app shares this through the Keychain, and has the
/// same rules, in core/choice.ts.
struct Choice: Codable, Equatable {
    /// The only mode to show, with several stops. Nil for every mode that is not hidden.
    var selected: Mode?
    /// Modes without even a button. Never all that could have one. Ferries are never in it.
    var hidden: [Mode] = []
    /// Ferries have a button. They have none when nil.
    var ferry: Bool?
    /// Show scheduled times only. Live times only when nil.
    var timetable: Bool?

    /// The modes that have a button.
    var available: [Mode] { Mode.allCases.filter { $0 == .ferry ? ferry == true : !hidden.contains($0) } }
    /// The modes to load.
    var shown: [Mode] { selected.map { [$0] } ?? available }

    /// Selects `mode`, or goes back to all of them if it was selected.
    mutating func toggle(_ mode: Mode) {
        selected = selected == mode ? nil : mode
    }

    static func load() -> Choice {
        guard let data = Keychain.read("choice"),
              var choice = try? JSONDecoder().decode(Choice.self, from: data),
              !choice.available.isEmpty
        else { return Choice() }
        if let selected = choice.selected, !choice.available.contains(selected) { choice.selected = nil }
        return choice
    }

    func save() {
        guard let data = try? JSONEncoder().encode(self) else { return }
        Keychain.write(data, to: "choice")
    }
}

/// The items that the app shares, stored the way expo-secure-store does (see src/widget.ios.ts).
enum Keychain {
    private static func query(_ key: String) -> [CFString: Any] {
        [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: "app:no-auth",
            kSecAttrGeneric: Data(key.utf8),
            kSecAttrAccount: Data(key.utf8),
        ]
    }

    static func read(_ key: String) -> Data? {
        var item: CFTypeRef?
        SecItemCopyMatching(query(key).merging([kSecReturnData: true]) { $1 } as CFDictionary, &item)
        return item as? Data
    }

    static func write(_ data: Data, to key: String) {
        let status = SecItemUpdate(query(key) as CFDictionary, [kSecValueData: data] as CFDictionary)
        guard status == errSecItemNotFound else { return }
        // This goes in the shared access group, because it is the first that the widget is entitled to.
        let new: [CFString: Any] = [
            kSecValueData: data,
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlock, // so it works while locked
        ]
        SecItemAdd(query(key).merging(new) { $1 } as CFDictionary, nil)
    }
}
