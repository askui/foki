// The data of the phone and the connection to the computer. This file has no user interface, so `ios/check.sh` can test it on a Mac.
import Foundation
import CryptoKit
import Security

struct Fact: Codable, Hashable { var k: String; var v: String }
struct Card: Codable, Hashable, Identifiable {
    var id, title, sub, agent, type, state, after, why: String
    var facts: [Fact]
    var draft, needsNote, due: String
    var rank: Int
    var note, result, link: String
    var you, `private`, sends: Bool
    var at: String
    var rev: Int
    var mail: Bool? // the phone can ask for a draft in Gmail
}
struct Figure: Codable, Hashable { var k, v, s, at: String }
struct Figures: Codable, Hashable, Identifiable { var id, title: String; var rows: [Figure] }
struct Job: Codable, Hashable, Identifiable { var id, title, memo, when, time, due: String; var repeats, `private`: Bool; var at: String; var rev: Int }
struct KeyResult: Codable, Hashable, Identifiable { var id, obj, name, target, by, value: String }
struct Goal: Codable, Hashable, Identifiable { var id, text: String; var results: [KeyResult] }
struct Vault: Codable, Hashable { var id, name: String }
struct Snapshot: Codable, Hashable { var vault: Vault; var now: String; var cards: [Card]; var tasks: [Job]; var vision: String; var goals: [Goal]; var numbers: [Figures]? }

/// One decision or one new task. The id lets the computer count it one time, also if the phone sends it again.
struct Change: Codable, Hashable, Identifiable {
    var id = UUID().uuidString
    var vault: String, act: String
    var item = "", title = "", note = "", text = "", who = "", at = ""
    var rev = 1
}
struct Outcome: Codable { var id: String; var ok: Bool; var error: String }
struct Answer: Codable { var results: [Outcome]; var state: Snapshot }
struct Welcome: Codable { var token: String; var state: Snapshot }
struct Problem: Codable { var error: String }

/// The computer that this phone belongs to. It lives in the keychain of this phone only.
struct Computer: Codable, Equatable {
    var hosts: [String], port: Int, fingerprint: String, token: String

    /// Reads the text of the QR code.
    static func read(_ text: String) -> (computer: Computer, code: String)? {
        guard let c = URLComponents(string: text.trimmingCharacters(in: .whitespacesAndNewlines)), c.scheme == "foki", c.host == "pair" else { return nil }
        let q = Dictionary((c.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        let hosts = (q["h"] ?? "").split(separator: ",").map(String.init).filter(isNear)
        guard q["v"] == "1", !hosts.isEmpty, let port = Int(q["p"] ?? ""), (1...65535).contains(port), let f = q["f"], f.count == 43, let code = q["c"], code.count >= 16 else { return nil }
        return (Computer(hosts: hosts, port: port, fingerprint: f, token: ""), code)
    }
    /// Only an address of a private network or a name of the local network.
    static func isNear(_ h: String) -> Bool {
        if h.range(of: #"^[A-Za-z0-9-]+\.local$"#, options: .regularExpression) != nil { return true }
        let p = h.split(separator: ".", omittingEmptySubsequences: false).compactMap { UInt8($0) }
        guard p.count == 4, h.split(separator: ".").count == 4 else { return false }
        return p[0] == 10 || p[0] == 127 || (p[0] == 172 && (16...31).contains(p[1])) || (p[0] == 192 && p[1] == 168) || (p[0] == 169 && p[1] == 254)
    }
}

enum DoorError: Error, Equatable { case away, removed, refused(String) }

/// Talks to the computer. It accepts only the certificate with the fingerprint from the QR code.
final class Door: NSObject, URLSessionDelegate, @unchecked Sendable {
    private let fingerprint: String
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 6; c.timeoutIntervalForResource = 20; c.waitsForConnectivity = false; c.urlCache = nil; c.httpCookieStorage = nil
        c.connectionProxyDictionary = [:]; c.allowsCellularAccess = false
        return URLSession(configuration: c, delegate: self, delegateQueue: nil)
    }()
    init(fingerprint: String) { self.fingerprint = fingerprint }
    func end() { session.invalidateAndCancel() }

    func urlSession(_ s: URLSession, didReceive ch: URLAuthenticationChallenge, completionHandler done: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard ch.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = ch.protectionSpace.serverTrust,
              let leaf = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first else { return done(.cancelAuthenticationChallenge, nil) }
        let print = Data(SHA256.hash(data: SecCertificateCopyData(leaf) as Data)).base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        print == fingerprint ? done(.useCredential, URLCredential(trust: trust)) : done(.cancelAuthenticationChallenge, nil)
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler done: @escaping (URLRequest?) -> Void) { done(nil) }

    /// Tries each address of the computer. The first one that answers wins.
    func post<T: Decodable>(_ path: String, _ body: some Encodable, to c: Computer) async throws -> (T, String) {
        let data = try JSONEncoder().encode(body)
        for host in c.hosts {
            var u = URLComponents(); u.scheme = "https"; u.host = host; u.port = c.port; u.path = path
            guard let url = u.url else { continue }
            var r = URLRequest(url: url); r.httpMethod = "POST"; r.httpBody = data; r.setValue("application/json", forHTTPHeaderField: "content-type")
            if !c.token.isEmpty { r.setValue("Bearer " + c.token, forHTTPHeaderField: "authorization") }
            guard let (d, res) = try? await session.data(for: r), let code = (res as? HTTPURLResponse)?.statusCode else { continue }
            if code == 200 { guard let v = try? JSONDecoder().decode(T.self, from: d) else { throw DoorError.refused("Foki on your computer has another version. Update both.") }; return (v, host) }
            if code == 401 { throw DoorError.removed }
            throw DoorError.refused((try? JSONDecoder().decode(Problem.self, from: d))?.error ?? "Your computer refused this.")
        }
        throw DoorError.away
    }
}

/// What is saved on the phone: the last copy, and the changes that the computer does not have yet.
struct Saved: Codable {
    var state: Snapshot?
    var queue: [Change] = []
    var synced: Date?

    /// The cards without the ones that the person decided already.
    var cards: [Card] { let gone = Set(queue.map(\.item)); return (state?.cards ?? []).filter { !gone.contains($0.id) }.sorted { ($0.order, $0.at) < ($1.order, $1.at) } }
    var tasks: [Job] { let gone = Set(queue.map(\.item)); return (state?.tasks ?? []).filter { !gone.contains($0.id) }.sorted { ($0.day, $0.at) < ($1.day, $1.at) } }
    var added: [Change] { queue.filter { $0.act == "add" } }

    /// Takes the answer of the computer. It gives the changes that the computer refused.
    mutating func take(_ a: Answer) -> [(Change, String)] {
        let r = Dictionary(a.results.map { ($0.id, $0) }, uniquingKeysWith: { x, _ in x })
        let no = queue.compactMap { c in r[c.id].flatMap { $0.ok ? nil : (c, $0.error) } }
        queue.removeAll { r[$0.id] != nil }; state = a.state; synced = Date(); return no
    }
}
extension Card { var order: Int { state == "finished" ? 4 : state == "stuck" ? 3 : !due.isEmpty && due <= Day.today ? 0 : rank <= 1 ? 1 : 2 } }
extension Job { var day: String { when == "someday" ? "9999" : !when.isEmpty ? when : !due.isEmpty ? due : "9998" } }
enum Day { static var today: String { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f.string(from: Date()) } }

/// The file of the copy. iOS encrypts it while the phone is locked, and no backup takes it.
enum Disk {
    static func file() throws -> URL { let d = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("Foki", isDirectory: true); try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true); return d.appendingPathComponent("copy.json") }
    static func load() -> Saved { guard let f = try? file(), let d = try? Data(contentsOf: f), let s = try? JSONDecoder().decode(Saved.self, from: d) else { return Saved() }; return s }
    static func save(_ s: Saved) throws {
        var f = try file(), v = URLResourceValues(); let d = try JSONEncoder().encode(s)
        #if os(iOS)
        try d.write(to: f, options: [.atomic, .completeFileProtection])
        #else
        try d.write(to: f, options: .atomic)
        #endif
        v.isExcludedFromBackup = true; try f.setResourceValues(v)
    }
    static func clear() { if let f = try? file() { try? FileManager.default.removeItem(at: f) } }
}
enum Keychain {
    private static let q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.askui.foki.phone", kSecAttrAccount: "computer"]
    static func load() -> Computer? { var o: CFTypeRef?; return SecItemCopyMatching(q.merging([kSecReturnData: true]) { a, _ in a } as CFDictionary, &o) == errSecSuccess ? (o as? Data).flatMap { try? JSONDecoder().decode(Computer.self, from: $0) } : nil }
    @discardableResult static func save(_ c: Computer) -> Bool { SecItemDelete(q as CFDictionary); guard let d = try? JSONEncoder().encode(c) else { return false }; return SecItemAdd(q.merging([kSecValueData: d, kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { a, _ in a } as CFDictionary, nil) == errSecSuccess }
    static func clear() { SecItemDelete(q as CFDictionary) }
}
