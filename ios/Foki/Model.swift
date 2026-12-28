import SwiftUI
import UIKit
@preconcurrency import UserNotifications

@MainActor final class Model: ObservableObject {
    @Published private(set) var saved = Disk.load()
    @Published private(set) var computer = Keychain.load()
    @Published private(set) var near = false
    @Published private(set) var busy = false
    @Published private(set) var last: Change?      // "Undo" shows for this one
    @Published var message = ""
    private var door: Door?, wait: Date = .distantPast, timer: Task<Void, Never>?
    static let undo: TimeInterval = 6

    var cards: [Card] { saved.cards }
    var tasks: [Job] { saved.tasks }

    func start() { timer?.cancel(); timer = Task { [weak self] in while !Task.isCancelled { await self?.sync(); try? await Task.sleep(for: .seconds(4)) } } }
    func stop() { timer?.cancel(); timer = nil; near = false }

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
    func forget() { door?.end(); door = nil; Keychain.clear(); Disk.clear(); computer = nil; saved = Saved(); last = nil; near = false; UNUserNotificationCenter.current().removeAllPendingNotificationRequests() }

    func sync() async {
        guard let c = computer, !busy else { return }; if last != nil, Date() >= wait { last = nil }
        struct Ask: Encodable { var changes: [Change] }
        let hold = last?.id, out = saved.queue.filter { $0.id != hold }; busy = true; defer { busy = false }
        let d = door ?? Door(fingerprint: c.fingerprint); door = d
        do {
            let (a, host): (Answer, String) = try await d.post("/sync", Ask(changes: out), to: c)
            guard computer?.token == c.token else { return }
            if c.hosts.first != host { var n = c; n.hosts = [host] + c.hosts.filter { $0 != host }; if Keychain.save(n) { computer = n } }
            let no = saved.take(a); near = true; write(); remind()
            if let (x, why) = no.first { message = (x.title.isEmpty ? "" : "\u{201C}" + x.title + "\u{201D}: ") + why }
        } catch DoorError.removed { forget(); message = "Your computer removed this phone. Connect it again." } catch DoorError.refused(let t) { near = false; message = t } catch { near = false }
    }

    func decide(_ x: Card, _ act: String, note: String = "") { add(Change(vault: saved.state?.vault.id ?? "", act: act, item: x.id, title: x.title, note: note, at: x.at, rev: x.rev)) }
    func finish(_ x: Job) { add(Change(vault: saved.state?.vault.id ?? "", act: "finish", item: x.id, title: x.title, at: x.at, rev: x.rev)) }
    func write(_ text: String, agent: Bool) { add(Change(vault: saved.state?.vault.id ?? "", act: "add", title: String(text.prefix(60)), text: text, who: agent ? "agent" : "me")) }
    private func add(_ c: Change) { saved.queue.append(c); last = c; wait = Date().addingTimeInterval(Self.undo); write() }
    func undo() { guard let c = last else { return }; saved.queue.removeAll { $0.id == c.id }; last = nil; write() }
    private func write() { do { try Disk.save(saved) } catch { message = "The phone could not save this. Check its free storage." } }

    /// One notification for each task with a day and a time. A private task does not show its title.
    private func remind() {
        let n = UNUserNotificationCenter.current(), list = tasks.filter { !$0.time.isEmpty && $0.day.count == 10 }
        n.removeAllPendingNotificationRequests(); guard !list.isEmpty else { return }
        n.requestAuthorization(options: [.alert, .sound]) { ok, _ in
            guard ok else { return }; let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd HH:mm"
            for x in list.prefix(60) { guard let d = f.date(from: x.day + " " + x.time), d > Date() else { continue }
                let c = UNMutableNotificationContent(); c.title = "Foki"; c.body = x.private ? "A private task is due." : x.title; c.sound = .default
                n.add(UNNotificationRequest(identifier: x.id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: d), repeats: false))) }
        }
    }
}
