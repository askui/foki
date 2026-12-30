// The data of the phone and the connection to the computer. This file has no user interface, so `ios/check.sh` can test it on a Mac.
import Foundation
import CryptoKit
import Security

struct Fact: Codable, Hashable { var k: String; var v: String }
/// A PDF, a picture or another document of a card. The phone loads it when the card shows it. "v" is one version of the file.
struct Paper: Codable, Hashable, Identifiable { var name, ext: String; var size: Int; var v: String; var mine: Bool?; var id: String { v }; var good: Bool { v.range(of: "^[0-9a-f]{8,64}$", options: .regularExpression) != nil && ext.range(of: "^[a-z]{2,5}$", options: .regularExpression) != nil } }
struct PaperData: Codable { var v, b64: String }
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
    var files: [Paper]?
    var question: String? // the agent waits for an answer. An old Foki on the computer does not send it
    var trail: Fact?, from: Fact? // why the card is back, and what it follows from
}
struct Figure: Codable, Hashable { var k, v, s, at: String }
struct Figures: Codable, Hashable, Identifiable { var id, title: String; var rows: [Figure] }
struct Step: Codable, Hashable { var t: String; var on: Bool }
struct Job: Codable, Hashable, Identifiable {
    var id, title, memo, when, time, due: String; var repeats, `private`: Bool; var at: String; var rev: Int
    var eve: Bool?, high: Bool?, check: [Step]?, goal: String?   // this evening, high priority, subtasks. An old Foki on the computer does not send them
}
struct Point: Codable, Hashable { var date: String; var value: Double }
struct Work: Codable, Hashable, Identifiable { var id, title, state: String }
struct KeyResult: Codable, Hashable, Identifiable {
    var id, obj, name, target, by, value: String
    var date: String?, share: Int?, low: Bool?, hand: Bool?, source: String?, hist: [Point]?, tasks: [Work]?
}
struct Goal: Codable, Hashable, Identifiable {
    var id, text: String; var detail: String?, by: String?; var results: [KeyResult]
    /// The mean progress of the key results that have a number. More than 100 percent counts as 100.
    var share: Int? { let l = results.compactMap(\.share).map { min($0, 100) }; return l.isEmpty ? nil : l.reduce(0, +) / l.count }
}
struct Vault: Codable, Hashable { var id, name: String }
/// A run of the computer that the phone can start
struct Run: Codable, Hashable, Identifiable { var id, name, what, state, last: String }
struct Client: Codable, Hashable, Identifiable { var id, name, state, plan, amount, ends: String; var stops: Bool; var paid, used, flag: String; var late: Bool; var link, source: String; var facts: [Fact]
    var word: String { ["trial": "On trial", "paying": "Paying", "unpaid": "Not paid", "free": "Free", "ended": "Ended"][state] ?? state }
    var end: String { ends.isEmpty ? "" : state == "trial" ? (ends < Day.today ? "Trial ended " : "Trial ends ") : state == "ended" ? "Ended " : stops ? "Ends " : "Renews " } }
struct Deal: Codable, Hashable, Identifiable { var id, name, company, stage, value, close, next, nextDate, last: String; var waits: Bool; var status: String }
struct Snapshot: Codable, Hashable { var vault: Vault; var now: String; var cards: [Card]; var tasks: [Job]; var vision: String; var goals: [Goal]; var numbers: [Figures]?; var notes: Bool?; var runs: [Run]?, clients: [Client]?, deals: [Deal]?; var order: [String]? }   // "notes": the computer takes changes of a note

/// One decision or one new task. The id lets the computer count it one time, also if the phone sends it again.
struct Change: Codable, Hashable, Identifiable {
    var id = UUID().uuidString
    var vault: String, act: String
    var item = "", title = "", note = "", text = "", who = "", at = ""
    var rev = 1
    var when: String?, due: String?, goal: String?   // of a task
    var high: Bool?, check: [Step]?, memo: String?, eve: Bool?
    var ids: [String]?                               // the new order of one part of the list
    var done: Bool?, gone: Bool?, n: Int?            // a new task that changed again before the computer had it. "n" counts these changes
}
extension Change { var lines: [String] { text.components(separatedBy: "\n") } }
struct Outcome: Codable { var id: String; var ok: Bool; var error: String; var item: String?; var n: Int?; var later: Bool? }
struct Answer: Codable { var results: [Outcome]; var state: Snapshot; var cloud: String? }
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

    var vault: String { state?.vault.id ?? "" }
    var mine: [Change] { queue.filter { $0.vault == vault } }
    /// The cards without the ones that the person decided already.
    var cards: [Card] { let gone = Set(mine.map(\.item)); return (state?.cards ?? []).filter { !gone.contains($0.id) }.sorted { ($0.order, $0.at) < ($1.order, $1.at) } }
    var tasks: [Job] {
        let gone = Set(mine.filter { $0.act != "edit" && $0.act != "order" }.map(\.item)), new = Dictionary(mine.filter { $0.act == "edit" }.map { ($0.item, $0) }, uniquingKeysWith: { _, b in b })
        return (state?.tasks ?? []).filter { !gone.contains($0.id) }.map { x in guard let c = new[x.id] else { return x }; var j = x; j.title = c.text; j.when = c.when ?? ""; j.due = c.due ?? ""; if j.when != x.when { j.eve = false }; j.eve = c.eve ?? j.eve; if j.when.count != 10 || c.eve == true && x.eve != true { j.time = "" }; j.high = c.high ?? j.high; j.check = c.check ?? j.check; j.memo = c.memo ?? j.memo; j.goal = c.goal ?? j.goal; return j }.sorted { ($0.day, $0.at) < ($1.day, $1.at) }
    }
    var added: [Change] { mine.filter { $0.act == "add" && $0.done != true && $0.gone != true } }
    /// All open tasks of the person in the parts of the list. A part without a task is not there.
    func parts(_ today: String = Day.today) -> [Part] {
        let all = tasks.map { Entry(job: $0) } + added.filter { $0.who != "agent" }.map { c in Entry(job: Job(id: c.id, title: c.lines.first ?? c.title, memo: c.lines.dropFirst().joined(separator: "\n"), when: c.when ?? "", time: "", due: c.due ?? "", repeats: false, private: false, at: "9", rev: 1, eve: c.eve ?? false, high: c.high ?? false, check: c.check ?? [], goal: c.goal ?? ""), new: c) }
        let place = Dictionary(sorted.enumerated().map { ($1, $0 + 1) }, uniquingKeysWith: { a, _ in a })   // a task without a place comes first, as on the computer
        func key(_ j: Job, _ k: Part.Kind) -> [String] { [k == .later ? j.when : "", String(format: "%05d", place[j.id] ?? 0), !j.due.isEmpty && j.due <= today ? j.due : "9", j.time.isEmpty ? "99" : j.time, j.high == true ? "0" : "1", j.due.isEmpty ? "9" : j.due, j.at] }
        return Part.Kind.allCases.compactMap { k in let l = all.filter { $0.job.part(today) == k }.sorted { key($0.job, k).lexicographicallyPrecedes(key($1.job, k)) }; return l.isEmpty ? nil : Part(id: k, list: l) }
    }
    /// The order that the person made by hand, with the changes that still wait
    var sorted: [String] { mine.filter { $0.act == "order" }.reduce(state?.order ?? []) { Self.join($0, $1.ids ?? []) } }
    static func join(_ old: [String], _ ids: [String]) -> [String] { old.filter { !ids.contains($0) } + ids }
    /// A new order for one part. Only one change of the order waits.
    mutating func sort(_ ids: [String]) -> (now: Change, was: Change?) {
        let v = vault, was = queue.last { $0.act == "order" && $0.vault == v }; queue.removeAll { $0.act == "order" && $0.vault == v }
        let c = Change(vault: v, act: "order", ids: Self.join(was?.ids ?? [], ids)); queue.append(c); return (c, was)
    }
    /// The text of the notification for one day: what is planned for it or late. A private task does not show its title.
    func digest(_ day: String) -> (text: String, count: Int)? {
        let l = parts(day).flatMap(\.list).map(\.job).filter { !$0.due.isEmpty && $0.due <= day || $0.when.count == 10 && $0.when <= day }; guard !l.isEmpty else { return nil }
        let names = l.filter { !$0.private }.prefix(3).map(\.title), more = l.count - names.count, late = l.filter { !$0.due.isEmpty && $0.due < day }.count
        return ((l.count == 1 ? "1 task: " : "\(l.count) tasks: ") + (names + (more > 0 ? [names.isEmpty ? "private" : "\(more) more"] : [])).joined(separator: ", ") + "." + (late > 0 ? " \(late) past the deadline." : ""), l.count)
    }
    /// The key result with the number that the person entered on the phone.
    func number(_ k: KeyResult) -> KeyResult { guard let c = mine.last(where: { $0.act == "measure" && $0.item == k.id }) else { return k }; var x = k; x.value = c.text; x.date = c.when; x.share = nil; return x }

    /// A task that the computer has: only the last version of a change waits.
    mutating func edit(_ x: Job, text: String, when: String, due: String, high: Bool? = nil, check: [Step]? = nil) -> Change {
        queue.removeAll { $0.act == "edit" && $0.item == x.id }
        let c = Change(vault: vault, act: "edit", item: x.id, title: x.title, text: text, at: x.at, rev: x.rev, when: when, due: due, goal: x.goal, high: high ?? x.high, check: check ?? x.check, memo: state?.notes == true ? x.memo : nil, eve: x.eve); queue.append(c); return c
    }
    /// A task that the computer does not have yet.
    mutating func change(_ id: String, _ f: (inout Change) -> Void) { guard let i = queue.firstIndex(where: { $0.id == id }) else { return }; f(&queue[i]); queue[i].n = (queue[i].n ?? 0) + 1 }

    /// Takes the answer of the computer. It gives the changes that the computer refused.
    mutating func take(_ a: Answer) -> [(Change, String)] {
        let r = Dictionary(a.results.map { ($0.id, $0) }, uniquingKeysWith: { x, _ in x })
        // An old copy can arrive after a new one, because there are two ways. Its answers count, its data does not.
        if a.state.now >= (state?.now ?? "") { state = a.state; synced = Self.time(a.state.now) ?? Date() }
        let no = queue.compactMap { c in r[c.id].flatMap { $0.ok || $0.later == true ? nil : (c, $0.error) } }
        queue = queue.compactMap { c in
            guard let o = r[c.id], o.later != true else { return c }
            // The person changed the new task again while it was on its way. The rest follows as a change of the task that the computer has now.
            guard c.act == "add", o.ok, (c.n ?? 0) > (o.n ?? 0), let x = a.state.tasks.first(where: { $0.id == o.item }) else { return nil }
            return Change(vault: c.vault, act: c.gone == true ? "delete" : c.done == true ? "finish" : "edit", item: x.id, title: c.title, text: c.text.split(separator: "\n").first.map(String.init) ?? x.title, at: x.at, rev: x.rev, when: c.when ?? "", due: c.due ?? "", goal: c.goal ?? (x.goal == nil ? nil : ""), high: c.high, check: c.check, memo: c.lines.count > 1 || !x.memo.isEmpty ? c.lines.dropFirst().joined(separator: "\n") : nil)
        }
        return no
    }
}
extension Saved { static func time(_ s: String) -> Date? { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f.date(from: s) } }

/// The way over iCloud Drive. The phone writes one file and reads the file of the computer. Both are encrypted with a key that comes from the key of this phone.
/// The place in iCloud Drive for the files of the phone. In a vault it is the hidden folder ".foki/phone", else a folder "Foki".
struct Place {
    let folder: URL, name: String   // the name for the computer: "drive", or "drive:" and the path in iCloud Drive
    init?(_ chosen: URL, drive: String = "com~apple~CloudDocs") {
        let p = chosen.standardizedFileURL.pathComponents; guard let i = p.lastIndex(of: drive) else { return nil }
        let rel = Array(p[(i + 1)...]), inside = (try? FileManager.default.contentsOfDirectory(atPath: chosen.path)) ?? []
        let vault = !rel.isEmpty && (inside.contains(".foki") || inside.contains("foki"))   // "foki" holds the notes of a vault: never write there
        let add = vault ? [".foki", "phone"] : rel.last == "Foki" ? [] : ["Foki"], all = rel + add
        folder = add.reduce(chosen) { $0.appendingPathComponent($1, isDirectory: true) }; name = all == ["Foki"] ? "drive" : "drive:" + all.joined(separator: "/")
    }
}
struct Box {
    struct Letter: Codable { var at: String; var changes: [Change] }
    let folder: URL; private let key, ikm: SymmetricKey
    init(token: String, documents: URL) {
        let ikm = SymmetricKey(data: Data(SHA256.hash(data: Data(token.utf8)))); self.ikm = ikm; func derive(_ what: String) -> SymmetricKey { HKDF<SHA256>.deriveKey(inputKeyMaterial: ikm, salt: Data("foki-box-1".utf8), info: Data(what.utf8), outputByteCount: 32) }
        key = derive("key"); folder = documents.appendingPathComponent(derive("name").withUnsafeBytes { $0.prefix(16).map { String(format: "%02x", $0) }.joined() }, isDirectory: true)
    }
    func put(_ l: Letter) throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        guard let d = try AES.GCM.seal(JSONEncoder().encode(l), using: key, authenticating: Data("foki-box-1|phone".utf8)).combined else { return }
        try with(folder.appendingPathComponent("phone.foki"), write: true) { try d.write(to: $0, options: .atomic) }
    }
    /// A file of a card. The computer leaves it here for a phone that is far away.
    func file(_ v: String) -> Data? {
        let n = HKDF<SHA256>.deriveKey(inputKeyMaterial: ikm, salt: Data("foki-box-1".utf8), info: Data(("file-" + v).utf8), outputByteCount: 32).withUnsafeBytes { $0.prefix(12).map { String(format: "%02x", $0) }.joined() }
        var d: Data?; try? with(folder.appendingPathComponent("file-" + n + ".foki"), write: false, wait: 40) { d = try Data(contentsOf: $0) }
        guard let d, let o = try? AES.GCM.open(AES.GCM.SealedBox(combined: d), using: key, authenticating: Data("foki-box-1|file".utf8)), let c = try? JSONDecoder().decode(PaperData.self, from: o), c.v == v else { return nil }; return Data(base64Encoded: c.b64)
    }
    func get() throws -> Answer? {
        var d: Data?; do { try with(folder.appendingPathComponent("state.foki"), write: false) { d = try Data(contentsOf: $0) } } catch { return nil }
        guard let d else { return nil }
        return try JSONDecoder().decode(Answer.self, from: AES.GCM.open(AES.GCM.SealedBox(combined: d), using: key, authenticating: Data("foki-box-1|computer".utf8)))
    }
    /// iCloud loads the newest version first. After 6 seconds without a network it stops, and the next round tries again.
    private func with(_ u: URL, write: Bool, wait: Double = 6, _ f: (URL) throws -> Void) throws {
        let c = NSFileCoordinator(); var e: NSError?, r: Error?; let stop = DispatchWorkItem { c.cancel() }; DispatchQueue.global().asyncAfter(deadline: .now() + wait, execute: stop); defer { stop.cancel() }
        if write { c.coordinate(writingItemAt: u, options: .forReplacing, error: &e) { do { try f($0) } catch { r = error } } } else { c.coordinate(readingItemAt: u, options: [], error: &e) { do { try f($0) } catch { r = error } } }
        if let x = r ?? e { throw x }
    }
    func clear() { try? FileManager.default.removeItem(at: folder) }
}
extension Card {
    /// What the person must answer on the card: a question of an agent, or the question before an approval
    var asks: String { state == "stuck" ? question ?? "" : state == "open" && !sends ? needsNote : "" }
    /// The change that brings the answer to the computer
    var reply: String { state == "stuck" ? "change" : "approve" }
}
extension Card { var order: Int { state == "finished" ? 4 : state == "stuck" ? 3 : !due.isEmpty && due <= Day.today ? 0 : rank <= 1 ? 1 : 2 } }
extension Job {
    var day: String { when == "someday" ? "9999" : !when.isEmpty ? when : !due.isEmpty ? due : "9998" }
    /// The part of the list. The page on the computer has the same rules (tIn, lMe): change both.
    func part(_ today: String) -> Part.Kind {
        let k: Part.Kind = !due.isEmpty && due <= today ? .today : when == "someday" ? .someday : when.isEmpty ? .any : when > today ? .later : eve == true && when == today ? .evening : .today
        return high == true && k != .later && k != .someday ? .high : k
    }
}
/// One line of the list: a task of the computer, or a new one that still waits on the phone.
/// The open task of the list. It keeps what the person writes until the card closes.
struct Draft: Equatable {
    struct Row: Identifiable, Equatable { let id = UUID(); var t: String, on: Bool }
    let e: Entry; var title, memo, when, due: String; var high: Bool, rows: [Row], more = "", goal: String
    init(_ e: Entry) { self.e = e; let x = e.job; title = x.title; memo = x.memo; when = x.when; due = x.due; high = x.high == true; goal = x.goal ?? ""; rows = (x.check ?? []).map { Row(t: $0.t, on: $0.on) } }
    mutating func add() { let t = more.trimmingCharacters(in: .whitespacesAndNewlines); more = ""; if !t.isEmpty, rows.count < 50 { rows.append(Row(t: String(t.prefix(200)), on: false)) } }
    /// The task with the changes. An empty title keeps the old one, and an empty subtask goes away.
    var job: Job {
        var d = self; d.add(); var x = e.job; let t = title.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespacesAndNewlines); if !t.isEmpty { x.title = t }
        let n = memo.trimmingCharacters(in: .whitespacesAndNewlines); if n != x.memo.trimmingCharacters(in: .whitespacesAndNewlines) { x.memo = n }
        if x.when != when { x.when = when; x.eve = false; if when.count != 10 { x.time = "" } }; x.due = due; if x.goal != nil { x.goal = goal }; if x.high != nil { x.high = high }
        if x.check != nil { x.check = d.rows.map { Step(t: $0.t.trimmingCharacters(in: .whitespacesAndNewlines), on: $0.on) }.filter { !$0.t.isEmpty } }; return x
    }
}
extension Job {
    /// Changes the task so that it shows in this part. "false": the deadline does not allow it. The page has the same rules (lTo): change both.
    mutating func move(to k: Part.Kind, day: String = "", _ today: String = Day.today) -> Bool {
        let from = part(today), now = !due.isEmpty && due <= today; if from == k, k != .later || day.isEmpty || day == when { return true }
        if now, k != .high, k != .today { return false }
        if high == true, k == .today || k == .evening || k == .any { high = false }
        switch k {
        case .high: high = true; if from == .later || from == .someday { when = today; eve = false }
        case .today: if !now { when = today; eve = false }
        case .evening: when = today; eve = true; time = ""
        case .any: when = ""; eve = false; time = ""
        case .someday: when = "someday"; eve = false; time = ""
        case .later: guard !day.isEmpty else { return false }; when = day; eve = false
        }
        return true
    }
}
/// One line of the list: the title of a part or a task. All lines are in one list, so that a task can move from one part to another.
enum Line: Hashable, Identifiable {
    case head(Part), task(Entry, Part.Kind)
    var id: String { switch self { case .head(let p): "#" + p.id.rawValue; case .task(let e, _): e.id } }
    static func all(_ parts: [Part], someday: Bool) -> [Line] { parts.flatMap { p in [.head(p)] + (p.id != .someday || someday ? p.list.map { .task($0, p.id) } : []) } }
    /// Where the task goes: its part, the day (only for "Upcoming") and the new order of the part.
    static func drop(_ l: [Line], _ from: Int, _ to: Int) -> (entry: Entry, part: Part.Kind, day: String, ids: [String])? {
        guard l.indices.contains(from), case .task(let e, _) = l[from] else { return nil }; var r = l; r.remove(at: from); let at = min(max(to > from ? to - 1 : to, 1), r.count)
        guard let h = r[..<at].lastIndex(where: { if case .head = $0 { true } else { false } }), case .head(let p) = r[h] else { return nil }
        let list = p.list.filter { $0.id != e.id }, i = min(at - h - 1, list.count); var ids = list.map(\.id); ids.insert(e.id, at: i)
        return (e, p.id, p.id == .later ? (i > 0 ? list[i - 1] : list.first)?.job.when ?? e.job.when : "", ids)
    }
}
struct Entry: Hashable, Identifiable { var job: Job; var new: Change?; var id: String { job.id } }
struct Part: Hashable, Identifiable {
    enum Kind: String, CaseIterable { case high = "High priority", today = "Today", evening = "This evening", any = "Any time", later = "Upcoming", someday = "Someday" }
    var id: Kind, list: [Entry]
}
enum Day {
    private static var f: DateFormatter { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f }
    static var today: String { text(Date()) }
    static func text(_ d: Date) -> String { f.string(from: d) }
    static func date(_ s: String) -> Date? { f.date(from: s) }
    /// The day for "Later": the next workday, the same as on the computer
    static func work(after d: Date = Date()) -> String { let c = Calendar.current; var n = d; repeat { n = c.date(byAdding: .day, value: 1, to: n) ?? n.addingTimeInterval(86400) } while [1, 7].contains(c.component(.weekday, from: n)); return text(n) }
    /// "Today", "Tomorrow", "Friday" or "3 Mar"
    static func name(_ s: String, _ today: String = Day.today) -> String {
        guard let d = date(s), let t = date(today) else { return s }; let n = Calendar.current.dateComponents([.day], from: t, to: d).day ?? 0, f = DateFormatter(); f.locale = Locale(identifier: "en_GB")
        f.dateFormat = n > 1 && n < 7 ? "EEEE" : s.prefix(4) == today.prefix(4) || abs(n) < 200 ? "d MMM" : "d MMM yyyy"; return n == 0 ? "Today" : n == 1 ? "Tomorrow" : n == -1 ? "Yesterday" : f.string(from: d)
    }
}

/// The file of the copy. iOS encrypts it while the phone is locked, and no backup takes it.
enum Disk {
    static func file() throws -> URL { let d = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("Foki", isDirectory: true); try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true); return d.appendingPathComponent("copy.json") }
    /// The files of the cards. They stay on the phone only while an open card names them.
    static func papers() throws -> URL { let d = try file().deletingLastPathComponent().appendingPathComponent("files", isDirectory: true); try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true); return d }
    static func paper(_ p: Paper) -> URL? { guard p.good, let d = try? papers().appendingPathComponent(p.v, isDirectory: true) else { return nil }; let n = p.name.replacingOccurrences(of: "/", with: " ").trimmingCharacters(in: CharacterSet(charactersIn: ". ")); return d.appendingPathComponent((n.isEmpty ? "File" : n) + "." + (p.ext == "md" ? "txt" : p.ext)) }
    static func keep(_ b: Data, _ p: Paper) throws -> URL {
        guard let u = paper(p) else { throw DoorError.away }; var d = try papers(), v = URLResourceValues(); v.isExcludedFromBackup = true; try d.setResourceValues(v); try FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
        #if os(iOS)
        try b.write(to: u, options: [.atomic, .completeFileProtection])
        #else
        try b.write(to: u, options: .atomic)
        #endif
        return u
    }
    static func tidy(_ cards: [Card]) { let live = Set(cards.flatMap { ($0.files ?? []).map(\.v) }); guard let d = try? papers(), let l = try? FileManager.default.contentsOfDirectory(at: d, includingPropertiesForKeys: nil) else { return }; for u in l where !live.contains(u.lastPathComponent) { try? FileManager.default.removeItem(at: u) } }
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
    static func clear() { if let d = try? papers() { try? FileManager.default.removeItem(at: d) }; if let f = try? file() { try? FileManager.default.removeItem(at: f) } }
}
enum Keychain {
    private static let q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.askui.foki.phone", kSecAttrAccount: "computer"]
    static func load() -> Computer? { var o: CFTypeRef?; return SecItemCopyMatching(q.merging([kSecReturnData: true]) { a, _ in a } as CFDictionary, &o) == errSecSuccess ? (o as? Data).flatMap { try? JSONDecoder().decode(Computer.self, from: $0) } : nil }
    @discardableResult static func save(_ c: Computer) -> Bool { SecItemDelete(q as CFDictionary); guard let d = try? JSONEncoder().encode(c) else { return false }; return SecItemAdd(q.merging([kSecValueData: d, kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { a, _ in a } as CFDictionary, nil) == errSecSuccess }
    static func clear() { SecItemDelete(q as CFDictionary) }
}
