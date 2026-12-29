import SwiftUI
import UIKit
@preconcurrency import UserNotifications

/// Holds the text of the open task. The card and the model use the same one, so the last letter is there when the app closes.
@MainActor final class Sheet: ObservableObject { @Published var d: Draft; init(_ d: Draft) { self.d = d } }

@MainActor final class Model: ObservableObject {
    @Published private(set) var saved = Disk.load()
    @Published private(set) var computer = Keychain.load()
    @Published private(set) var near = false
    @Published private(set) var busy = false
    @Published private(set) var last: Change?      // "Undo" shows for this one
    private var moved: (now: Change, was: Change?)? // the new order that belongs to "last"
    private var before: Change?                    // the change that "last" replaced: "Undo" brings it back
    @Published var message = ""
    @Published private(set) var open: String?      // the id of the open task of the list
    private(set) var draft: Sheet?                 // its text. The card writes each letter into it, and the list does not draw again
    private var door: Door?, wait: Date = .distantPast, timer: Task<Void, Never>?
    static let undo: TimeInterval = 6
    @Published private(set) var cloud = UserDefaults.standard.bool(forKey: "cloud")   // the person turned on iCloud
    @Published private(set) var root: URL?         // iCloud Drive, or a folder in it, for example the vault
    private var place: Place?
    @Published private(set) var strange = false    // the computer does not use the chosen folder
    var folder: String { let n = place?.name ?? ""; return n == "drive" ? "iCloud Drive" : n.replacingOccurrences(of: "/.foki/phone", with: "").replacingOccurrences(of: "/Foki", with: "").components(separatedBy: CharacterSet(charactersIn: "/:")).last ?? "" }
    private var letter: [Change]?

    var cards: [Card] { saved.cards }
    var tasks: [Job] { saved.tasks }

    func start() { planned = nil; if computer != nil { remind() }; timer?.cancel(); timer = Task { [weak self] in self?.openCloud(); while !Task.isCancelled { await self?.sync(); try? await Task.sleep(for: .seconds(4)) } } }
    func stop() { timer?.cancel(); timer = nil; near = false; if computer != nil { remind() } }
    /// The person leaves the app: send what waits, also a change that still shows "Undo".
    func leave() {
        close(); stop(); last = nil; guard !saved.queue.isEmpty else { return }; let a = UIApplication.shared; var id = UIBackgroundTaskIdentifier.invalid
        id = a.beginBackgroundTask { a.endBackgroundTask(id); id = .invalid }; Task { while busy { try? await Task.sleep(for: .milliseconds(200)) }; await sync(); if timer == nil { near = false }; if id != .invalid { a.endBackgroundTask(id); id = .invalid } }
    }

    /// Opens the folder that the person chose in iCloud Drive.
    private func openCloud() {
        guard cloud, root == nil else { return }
        #if DEBUG
        if let p = ProcessInfo.processInfo.environment["FOKI_CLOUD"] { root = URL(fileURLWithPath: p); place = Place(root!, drive: root!.lastPathComponent); return }
        #endif
        var old = false
        guard let d = UserDefaults.standard.data(forKey: "folder"), let u = try? URL(resolvingBookmarkData: d, bookmarkDataIsStale: &old), u.startAccessingSecurityScopedResource() else { return }
        if old, let n = try? u.bookmarkData() { UserDefaults.standard.set(n, forKey: "folder") }; root = u; place = Place(u)
    }
    func choose(_ u: URL) async {
        guard u.startAccessingSecurityScopedResource() else { message = "The phone cannot use this folder. Choose it again."; return }
        guard let p = Place(u) else { u.stopAccessingSecurityScopedResource(); message = "This folder is not in iCloud Drive. Choose your vault in iCloud Drive, or \"iCloud Drive\" itself."; return }
        guard let d = try? u.bookmarkData() else { u.stopAccessingSecurityScopedResource(); message = "The phone cannot use this folder. Choose it again."; return }
        noCloud(); place = p
        UserDefaults.standard.set(d, forKey: "folder"); UserDefaults.standard.set(true, forKey: "cloud"); root = u; cloud = true; await sync()
    }
    func cloudOff() async { box?.clear(); noCloud(); await sync() }
    private func noCloud() { root?.stopAccessingSecurityScopedResource(); root = nil; place = nil; strange = false; cloud = false; letter = nil; UserDefaults.standard.removeObject(forKey: "cloud"); UserDefaults.standard.removeObject(forKey: "folder") }
    private var box: Box? { guard cloud, let p = place, let c = computer else { return nil }; return Box(token: c.token, documents: p.folder) }
    /// Leaves the changes in iCloud and takes the last copy of the computer from there.
    private func post(_ out: [Change]) async {
        guard let b = box else { return }; let new = letter != out
        let a: Answer? = await Task.detached { if new { try? b.put(.init(at: Date().ISO8601Format(), changes: out)) }; return try? b.get() }.value; letter = out
        if let a, computer != nil, a.state.now > (saved.state?.now ?? "") || a.results.contains(where: { r in r.later != true && saved.queue.contains { $0.id == r.id } }) { tell(saved.take(a)); write(); remind() }
    }
    private func tell(_ no: [(Change, String)]) { if !no.isEmpty { message = no.map { ($0.0.title.isEmpty ? "" : "\u{201C}" + $0.0.title + "\u{201D}: ") + $0.1 }.joined(separator: "\n") } }

    func pair(_ text: String) async {
        guard let (c, code) = Computer.read(text) else { message = "This is not a code of Foki."; return }
        busy = true; defer { busy = false }
        struct Ask: Encodable { var code, name: String }
        let d = Door(fingerprint: c.fingerprint)
        do {
            let (w, host): (Welcome, String) = try await d.post("/pair", Ask(code: code, name: UIDevice.current.name), to: c)
            var mine = c; mine.token = w.token; mine.hosts = [host] + c.hosts.filter { $0 != host }
            guard Keychain.save(mine) else { message = "The phone did not save the connection. Try again."; return }
            door?.end(); door = d; computer = mine; saved = Saved(state: w.state, queue: [], synced: Date()); write(); near = true; message = ""
        } catch DoorError.refused(let t) { d.end(); message = t } catch { d.end(); message = "The phone does not reach your computer. Use the same Wi-Fi, allow \"Local Network\" for Foki in the settings of the phone, and make a new code." }
    }
    func forget() { box?.clear(); noCloud(); door?.end(); door = nil; Keychain.clear(); Disk.clear(); computer = nil; saved = Saved(); last = nil; near = false; planned = nil; UNUserNotificationCenter.current().removeAllPendingNotificationRequests(); UNUserNotificationCenter.current().setBadgeCount(0) }

    private var loads: [String: Task<URL?, Never>] = [:]
    /// A file of a card: from the phone, from the computer in the same network, or from iCloud. Nil if the phone does not reach it.
    func file(_ p: Paper) async -> URL? {
        if let t = loads[p.v] { return await t.value }
        let t = Task { () -> URL? in
            if let u = Disk.paper(p), FileManager.default.fileExists(atPath: u.path) { return u }; guard p.good, let c = computer else { return nil }; struct Ask: Encodable { var v: String }
            var b: Data?; if near { let d = door ?? Door(fingerprint: c.fingerprint); door = d; if let (r, _): (PaperData, String) = try? await d.post("/file", Ask(v: p.v), to: c), r.v == p.v { b = Data(base64Encoded: r.b64) } }
            if b == nil, let x = box { b = await Task.detached { x.file(p.v) }.value }
            guard let b, computer?.token == c.token else { return nil }; return try? Disk.keep(b, p)
        }
        loads[p.v] = t; let u = await t.value; loads[p.v] = nil; return u
    }

    func sync() async {
        guard let c = computer, !busy else { return }; if last != nil, Date() >= wait { last = nil; moved = nil }
        struct Ask: Encodable { var changes: [Change]; var cloud: String? }
        // A new task that is open on the phone waits, because it gets another id on the computer.
        busy = true; defer { busy = false }; let stay = [last?.id, moved?.now.id, draft?.d.e.new?.id], out = saved.queue.filter { !stay.contains($0.id) }; await post(out); let folder = cloud ? place?.name : ""
        let d = door ?? Door(fingerprint: c.fingerprint); door = d
        do {
            let (a, host): (Answer, String) = try await d.post("/sync", Ask(changes: out, cloud: folder), to: c)
            guard computer?.token == c.token else { return }
            if c.hosts.first != host { var n = c; n.hosts = [host] + c.hosts.filter { $0 != host }; if Keychain.save(n) { computer = n } }
            let no = saved.take(a); near = true; write(); remind(); Disk.tidy(saved.state?.cards ?? [])
            tell(no); strange = !(folder ?? "").isEmpty && a.cloud != folder && !(folder == "drive" && a.cloud == nil)
        } catch DoorError.removed { forget(); message = "Your computer removed this phone. Connect it again." } catch DoorError.refused(let t) { near = false; message = t } catch { near = false }
    }

    /// The card leaves and comes back on the next workday.
    func later(_ x: Card) { var c = Change(vault: saved.state?.vault.id ?? "", act: "later", item: x.id, title: x.title, at: x.at, rev: x.rev); c.when = Day.work(); add(c) }
    func decide(_ x: Card, _ act: String, note: String = "") { add(Change(vault: saved.state?.vault.id ?? "", act: act, item: x.id, title: x.title, note: note, at: x.at, rev: x.rev)) }
    /// "x" is the task with its new text, day, deadline, priority and subtasks.
    func edit(_ x: Job) { moved = nil; before = saved.queue.last { $0.act == "edit" && $0.item == x.id }; last = saved.edit(x, text: x.title, when: x.when, due: x.due); wait = Date().addingTimeInterval(Self.undo); write() }
    /// A new task that still waits on the phone
    func change(_ c: Change, _ f: (inout Change) -> Void) { moved = nil; before = saved.queue.first { $0.id == c.id }; saved.change(c.id, f); last = saved.queue.first { $0.id == c.id }; wait = Date().addingTimeInterval(Self.undo); write() }
    /// One way to change a line of the list, on the computer or still on the phone
    func set(_ e: Entry, _ f: (inout Job) -> Void) { var j = e.job; f(&j); guard j != e.job else { return }; if let c = e.new { change(c) { if j.title != e.job.title || j.memo != e.job.memo { $0.text = j.title + (j.memo.isEmpty ? "" : "\n" + j.memo); $0.title = String(j.title.prefix(60)) }; $0.when = j.when; $0.due = j.due; $0.high = j.high; $0.check = j.check; $0.goal = j.goal; $0.eve = j.eve } } else { edit(j) } }
    /// An old Foki on the computer has no order for the phone.
    var sorts: Bool { saved.state?.order != nil }
    /// The person dragged a task to another place, maybe into another part or to another day.
    func drop(_ l: [Line], _ from: Int, _ to: Int) {
        guard let d = Line.drop(l, from, to) else { return }; var j = d.entry.job
        guard j.move(to: d.part, day: d.day) else { message = "The deadline is today or over. Change the deadline first."; return }
        if j != d.entry.job { set(d.entry) { $0 = j }; moved = saved.sort(d.ids) } else { _ = saved.sort(d.ids) }; write()
    }
    /// The person dropped the task on a target at the bottom: it goes to the top of that part.
    func put(_ id: String, _ k: Part.Kind, _ day: String = "") {
        let parts = saved.parts(); guard let e = parts.flatMap(\.list).first(where: { $0.id == id }) else { return }; var j = e.job
        guard j.move(to: k, day: day) else { message = "The deadline is today or over. Change the deadline first."; return }; guard j != e.job else { return }
        set(e) { $0 = j }; moved = saved.sort([id] + (parts.first { $0.id == k }?.list.map(\.id).filter { $0 != id } ?? [])); write()
    }
    func show(_ e: Entry) { close(); draft = Sheet(Draft(e)); open = e.id }
    func drop() { draft = nil; open = nil }
    /// Closes the open task and keeps its changes.
    func close() { guard let d = draft?.d else { return }; drop(); let x = d.job; set(d.e) { $0 = x } }
    /// An old Foki on the computer does not take a changed note.
    func notes(_ e: Entry) -> Bool { e.new != nil || saved.state?.notes == true }
    func finish(_ e: Entry) { if let c = e.new { change(c) { $0.done = true } } else { finish(e.job) } }
    func delete(_ e: Entry) { if let c = e.new { change(c) { $0.gone = true } } else { add(Change(vault: saved.state?.vault.id ?? "", act: "delete", item: e.job.id, title: e.job.title, at: e.job.at, rev: e.job.rev)) } }
    /// An old Foki on the computer has no subtasks for the phone.
    var rich: Bool { (saved.state?.tasks ?? []).allSatisfy { $0.check != nil } }
    func measure(_ k: KeyResult, _ text: String) { saved.queue.removeAll { $0.act == "measure" && $0.item == k.id }; add(Change(vault: saved.state?.vault.id ?? "", act: "measure", item: k.id, title: k.name, text: text, when: Day.today)) }
    func finish(_ x: Job) { add(Change(vault: saved.state?.vault.id ?? "", act: "finish", item: x.id, title: x.title, at: x.at, rev: x.rev)) }
    func write(_ text: String, agent: Bool, goal: String? = nil, when: String? = nil, due: String? = nil) { add(Change(vault: saved.state?.vault.id ?? "", act: "add", title: String((text.split(separator: "\n").first ?? "").prefix(60)), text: text, who: agent ? "agent" : "me", when: when, due: due, goal: goal)) }
    /// Starts a run on the computer. "at" lets the computer refuse a press that is older than an hour.
    func run(_ r: Run) { add(Change(vault: saved.state?.vault.id ?? "", act: "run", item: r.id, title: r.name, at: Date().ISO8601Format())) }
    func waits(_ r: Run) -> Bool { saved.mine.contains { $0.act == "run" && $0.item == r.id } }
    /// An old Foki on the computer does not take the goal of a task.
    var goals: [KeyResult] { saved.state?.runs == nil ? [] : (saved.state?.goals ?? []).flatMap(\.results) }
    private func add(_ c: Change) { before = nil; moved = nil; saved.queue.append(c); last = c; wait = Date().addingTimeInterval(Self.undo); write() }
    func undo() { guard let c = last else { return }; if let o = moved { saved.queue.removeAll { $0.id == o.now.id }; if let w = o.was { saved.queue.append(w) } }; moved = nil; if let b = before, b.id == c.id { saved.change(b.id) { let n = $0.n; $0 = b; $0.n = n } } else { saved.queue.removeAll { $0.id == c.id }; if let b = before { saved.queue.append(b) } }; last = nil; before = nil; write() }
    private func write() { do { try Disk.save(saved) } catch { message = "The phone could not save this. Check its free storage." } }

    /// The time of the notification for the open tasks, in minutes of the day. -1 is off.
    @Published var daily = UserDefaults.standard.object(forKey: "daily") as? Int ?? 480 { didSet { UserDefaults.standard.set(daily, forKey: "daily"); remind() } }
    /// One notification for each task with a day and a time, and one each day for all open tasks. It comes from the copy on the phone, so it needs no connection. A private task does not show its title.
    @Published var blocked = false
    private var planned: [String]?
    private func remind() {
        let n = UNUserNotificationCenter.current(), list = tasks.filter { !$0.time.isEmpty && $0.day.count == 10 }, at = daily, cal = Calendar.current
        let days: [(Date, String, Int)] = at < 0 ? [] : (0..<7).compactMap { i in guard let d = cal.date(byAdding: .day, value: i, to: cal.startOfDay(for: Date())), let t = cal.date(bySettingHour: at / 60, minute: at % 60, second: 0, of: d), t > Date(), let s = saved.digest(Day.text(d)) else { return nil }; return (t, s.text, s.count) }
        let plan = days.map { "\($0.0) \($0.1)" } + list.map { "\($0.id) \($0.day) \($0.time) \($0.title) \($0.memo) \($0.private)" } + ["\(saved.digest(Day.today)?.count ?? 0) \(at)"]; guard plan != planned else { return }; planned = plan
        n.removeAllPendingNotificationRequests(); n.setBadgeCount(at < 0 ? 0 : saved.digest(Day.today)?.count ?? 0); guard !list.isEmpty || !days.isEmpty else { return }
        n.requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
            Task { @MainActor in self.blocked = !ok }
            guard ok else { return }; let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd HH:mm"
            for (t, text, count) in days { let c = UNMutableNotificationContent(); c.title = "Your open tasks"; c.body = text; c.sound = .default; c.badge = count as NSNumber
                n.add(UNNotificationRequest(identifier: "day-" + Day.text(t), content: c, trigger: UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: t), repeats: false))) }
            for x in list.prefix(50) { guard let d = f.date(from: x.day + " " + x.time), d > Date() else { continue }
                let c = UNMutableNotificationContent(); c.title = x.private ? "A private task is due" : x.title; c.body = x.private ? "" : String(x.memo.prefix(150)); c.sound = .default
                n.add(UNNotificationRequest(identifier: x.id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: d), repeats: false))) }
        }
    }
}
