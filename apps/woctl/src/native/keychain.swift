import Foundation
import Security

// Bounds mirror secrets.ts and leave room for JSON escaping.
let maxWireBytes = 128 * 1024
let maxKeyBytes = 256
let maxValueBytes = 16 * 1024

func reply(_ status: String, value: String? = nil) {
    var fields = ["status": status]
    if let value { fields["value"] = value }
    guard let output = try? JSONEncoder().encode(fields), output.count <= maxWireBytes else { exit(1) }
    do { try FileHandle.standardOutput.write(contentsOf: output) }
    catch { exit(1) }
}

func readInput() throws -> Data {
    var input = Data()
    // Read to EOF without retaining more than the limit plus one byte.
    while input.count <= maxWireBytes {
        guard let chunk = try FileHandle.standardInput.read(upToCount: maxWireBytes + 1 - input.count),
              !chunk.isEmpty else { break }
        input.append(chunk)
    }
    return input
}

func validKeyPart(_ value: String) -> Bool {
    !value.isEmpty && value.utf8.count <= maxKeyBytes && !value.utf8.contains(0)
}

// Foundation collapses duplicate keys. Count separators outside strings after validating JSON syntax.
func fieldCount(_ input: Data) -> Int {
    var count = 0
    var quoted = false
    var escaped = false
    for byte in input {
        if escaped { escaped = false }
        else if byte == 0x5c && quoted { escaped = true }
        else if byte == 0x22 { quoted.toggle() }
        else if byte == 0x3a && !quoted { count += 1 }
    }
    return count
}

func report(_ status: OSStatus, missing: Bool = false, duplicate: Bool = false) {
    switch status {
    case errSecItemNotFound where missing: reply("missing")
    case errSecDuplicateItem where duplicate: reply("duplicate")
    case errSecAuthFailed, errSecInteractionNotAllowed, errSecUserCanceled, errSecNoAccessForItem:
        reply("denied")
    case errSecNotAvailable, errSecNoSuchKeychain, errSecNoDefaultKeychain:
        reply("unavailable")
    default: reply("failed")
    }
}

func run() {
    guard let input = try? readInput(), input.count <= maxWireBytes, !input.contains(0),
          String(data: input, encoding: .utf8) != nil,
          let fields = (try? JSONSerialization.jsonObject(with: input)) as? [String: String],
          fields.count == fieldCount(input),
          let op = fields["op"], ["get", "create", "delete"].contains(op),
          let service = fields["service"], validKeyPart(service),
          let name = fields["name"], validKeyPart(name) else {
        return reply("invalid-request")
    }
    let value = fields["value"]
    if op == "create" {
        guard fields.count == 4, let value, value.utf8.count <= maxValueBytes else {
            return reply("invalid-request")
        }
    } else if fields.count != 3 {
        return reply("invalid-request")
    }

    // The file-based keychain works for an unsigned CLI. Disable prompts in this helper process only.
    let interactionStatus = SecKeychainSetUserInteractionAllowed(false)
    guard interactionStatus == errSecSuccess else { return report(interactionStatus) }
    var defaultKeychain: SecKeychain?
    let keychainStatus = SecKeychainCopyDefault(&defaultKeychain)
    guard keychainStatus == errSecSuccess, let keychain = defaultKeychain else {
        return report(keychainStatus)
    }
    var query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrAccount as String: name,
    ]
    if op == "create", let value {
        query[kSecUseKeychain as String] = keychain
        query[kSecValueData as String] = Data(value.utf8)
        // Add only: never read and replace on a duplicate.
        let status = SecItemAdd(query as CFDictionary, nil)
        return status == errSecSuccess ? reply("created") : report(status, duplicate: true)
    }

    // Read and delete from the same keychain used for adds, not the full search list.
    query[kSecMatchSearchList as String] = [keychain]
    if op == "delete" {
        let status = SecItemDelete(query as CFDictionary)
        return status == errSecSuccess ? reply("deleted") : report(status, missing: true)
    }
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    guard status == errSecSuccess else { return report(status, missing: true) }
    guard let data = result as? Data, data.count <= maxValueBytes else { return reply("failed") }
    let storedValue = String(decoding: data, as: UTF8.self)
    guard storedValue.utf8.elementsEqual(data) else { return reply("failed") }
    reply("found", value: storedValue)
}

run()
