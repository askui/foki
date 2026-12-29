// Uses the code of the app (Core.swift) against a real Foki server on this Mac. `scripts/phonetest.mjs` starts it.
import Foundation
import CryptoKit
var bad = 0
func ok(_ n: String, _ v: Bool) { print((v ? "ok   " : "FAIL ") + n); if !v { bad += 1 } }
struct Ask: Encodable { var changes: [Change]; var cloud = "" }
struct Code: Encodable { var code, name: String }
let link = CommandLine.arguments[1]
let (c0, code) = Computer.read(link)!
ok("a wrong address is refused", Computer.read(link.replacingOccurrences(of: "h=", with: "h=evil.example.com&x=")) == nil && Computer.read("https://example.com") == nil && !Computer.isNear("8.8.8.8") && !Computer.isNear("10.0.0.1.example.com") && Computer.isNear("my-mac.local"))
var wrong = c0; wrong.fingerprint = String(c0.fingerprint.reversed())
do { let _: (Welcome, String) = try await Door(fingerprint: wrong.fingerprint).post("/pair", Code(code: code, name: "x"), to: wrong); ok("another certificate is refused", false) } catch { ok("another certificate is refused", error as? DoorError == .away) }
let door = Door(fingerprint: c0.fingerprint)
let (w, host): (Welcome, String) = try await door.post("/pair", Code(code: code, name: "Test phone"), to: c0)
var c = c0; c.token = w.token
ok("the phone connects at \(host.hasSuffix(".local") ? "a name" : "an address")", !w.token.isEmpty)
var s = Saved(state: w.state)
ok("the cards are there", w.state.vault.name == "ws" && s.cards.map(\.id) == ["A-1", "A-2", "A-3", "A-4"] && s.tasks.map(\.id) == ["T-1"])
let v = w.state.vault.id, x = s.cards[0]
s.queue = [Change(vault: v, act: "approve", item: x.id, title: x.title, at: x.at, rev: x.rev), Change(vault: v, act: "approve", item: "A-2", title: "Mail", at: s.cards[1].at, rev: 1), Change(vault: v, act: "add", title: "Buy paper", text: "Buy paper", who: "me"), Change(vault: v, act: "later", item: "A-3", title: "Wait", at: s.cards[2].at, rev: 1, when: Day.work())]
ok("a decided card leaves the phone at once", s.cards.map(\.id) == ["A-4"] && s.added.count == 1)
ok("the numbers are there, without the private ones", w.state.numbers?.map(\.title) == ["Company"] && w.state.numbers?[0].rows.map(\.v) == ["12"] && w.state.numbers?[0].rows[0].s == "From the test")
let file = try JSONEncoder().encode(s); s = try JSONDecoder().decode(Saved.self, from: file); ok("the queue survives a restart of the app", s.queue.count == 4)
let again = s.queue
let (a, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); let no = s.take(a)
ok("the computer takes the decision and the task, and refuses a message", no.count == 1 && no[0].0.item == "A-2" && s.queue.isEmpty && s.cards.map(\.id) == ["A-2", "A-4"] && s.tasks.count == 2)
ok("a card for later leaves the computer list too, until the next workday", !s.cards.contains { $0.id == "A-3" } && ![1, 7].contains(Calendar.current.component(.weekday, from: Day.date(Day.work())!)) && Day.work(after: Day.date("2027-01-01")!) == "2027-01-04")
let paper = s.cards[0].files?.first; ok("a card names its PDF, and not a file outside the vault or in a hidden folder", paper?.ext == "pdf" && paper?.name == "Card" && s.cards[0].files?.count == 1 && paper!.good)
do { struct V: Encodable { var v: String }; let (f, _): (PaperData, String) = try await door.post("/file", V(v: paper!.v), to: c); ok("the phone gets the PDF", f.v == paper!.v && Data(base64Encoded: f.b64)?.starts(with: Data("%PDF-".utf8)) == true)
    do { let _: (PaperData, String) = try await door.post("/file", V(v: "../../Card.pdf"), to: c); ok("the phone cannot ask for another file", false) } catch { ok("the phone cannot ask for another file", true) }
    var c2 = c; c2.token = String(repeating: "b", count: 43); do { let _: (PaperData, String) = try await door.post("/file", V(v: paper!.v), to: c2); ok("another phone gets no file", false) } catch { ok("another phone gets no file", error as? DoorError == .removed) } }
let mail = s.cards[0]; s.queue = [Change(vault: v, act: "draft", item: "A-2", title: "Mail", at: mail.at, rev: mail.rev)]; let (e, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); ok("the phone can ask for a draft of an email", mail.mail == true && s.take(e).isEmpty && s.cards.map(\.id) == ["A-4"])
let (b, _): (Answer, String) = try await door.post("/sync", Ask(changes: again), to: c); ok("the same changes again do nothing", b.state.tasks.count == 2)
// goals
let goal = b.state.goals.first { $0.id == "o1" }, k1 = goal?.results.first { $0.id == "k1" }, k2 = goal?.results.first { $0.id == "k2" }
ok("the goals come with progress, history and work", k1?.share == 40 && k1?.hist?.count == 2 && k1?.hand == true && k1?.tasks?.first?.title == "Work" && k2?.value == "12" && k2?.share == 50 && k2?.hand == false && goal?.share == 45)

// without a connection
s = Saved(state: b.state); let task = s.tasks.first { $0.id == "T-1" }!
_ = s.edit(task, text: "First", when: "2027-03-01", due: ""); _ = s.edit(s.tasks.first { $0.id == "T-1" }!, text: "Second", when: "2027-03-02", due: "2027-03-05")
ok("offline, a task shows its new text, and only the last change waits", s.queue.count == 1 && s.tasks.first { $0.id == "T-1" }?.title == "Second")
s.queue.append(Change(vault: v, act: "add", title: "New", text: "New", who: "me", when: "2027-02-01")); let new = s.queue.last!
s.queue.append(Change(vault: v, act: "measure", item: "k1", title: "k", text: "5", when: Day.today)); ok("offline, a goal shows the new number", s.number(k1!).value == "5")
s.queue.append(Change(vault: "other", act: "add", title: "Other", text: "Other", who: "me")); ok("a task of another vault does not show here", s.added.map(\.title) == ["New"])
let sent = s.queue; s.change(new.id) { $0.text = "New text"; $0.due = "2027-02-09" } // it changes while it is on its way
let (o1, _): (Answer, String) = try await door.post("/sync", Ask(changes: sent), to: c); ok("the offline changes arrive", s.take(o1).isEmpty && s.state?.tasks.first { $0.id == "T-1" }?.due == "2027-03-05" && s.state?.goals.flatMap(\.results).first { $0.id == "k1" }?.value == "5")
ok("a change for another vault waits, and the late change follows", s.queue.map(\.act) == ["edit", "add"] && s.tasks.contains { $0.title == "New text" })
let (o2, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); _ = s.take(o2); ok("the late change arrives", s.state?.tasks.first { $0.title == "New text" }?.due == "2027-02-09" && s.queue.count == 1)
let t2 = s.tasks.first { $0.id == "T-1" }!, e1 = s.edit(t2, text: "Third", when: "", due: ""), _: (Answer, String) = try await door.post("/sync", Ask(changes: [e1]), to: c) // the answer is lost
_ = s.edit(s.tasks.first { $0.id == "T-1" }!, text: "Fourth", when: "", due: ""); let (o3, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); ok("a lost answer does not block the next change", s.take(o3).isEmpty && s.state?.tasks.first { $0.id == "T-1" }?.title == "Fourth")

// parts, subtasks, delete
s.queue.removeAll(); let day = "2027-01-10"
func j(_ id: String, _ when: String, _ due: String = "", high: Bool = false, eve: Bool = false) -> Job { Job(id: id, title: id, memo: "", when: when, time: "", due: due, repeats: false, private: false, at: "2027" + id, rev: 1, eve: eve, high: high, check: []) }
var p = Saved(state: s.state); p.state!.tasks = [j("a", ""), j("b", day), j("c", "2027-01-12", high: true), j("d", "someday", high: true), j("e", "", high: true), j("f", "2027-01-11"), j("g", "", "2027-01-08"), j("h", day, eve: true), j("i", "2027-01-20", day)]
p.queue = [Change(vault: v, act: "add", title: "n", text: "n\nmore", who: "me", high: true), Change(vault: v, act: "add", title: "agent", text: "agent", who: "agent")]
let shown = p.parts(day).map { ($0.id.rawValue + ":" + $0.list.map(\.job.title).joined()) }; ok("the list has parts like the page: \(shown)", shown == ["High priority:en", "Today:gib", "This evening:h", "Any time:a", "Upcoming:fc", "Someday:d"])
ok("a new task keeps its note", p.parts(day)[0].list[1].job.memo == "more"); ok("a day has a name", Day.name("2027-01-11", day) == "Tomorrow" && Day.name("2027-01-12", day) == "Tuesday" && Day.name("2027-02-03", day) == "3 Feb")
let st = s.tasks.first { $0.id == "T-1" }!; _ = s.edit(st, text: st.title, when: st.when, due: st.due, high: true, check: [Step(t: "One", on: false), Step(t: "Two", on: true)])
let (q1, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); ok("subtasks and priority arrive", s.take(q1).isEmpty && s.state?.tasks.first { $0.id == "T-1" }?.check?.map(\.on) == [false, true] && s.state?.tasks.first { $0.id == "T-1" }?.high == true)
s.queue = [Change(vault: v, act: "add", title: "Gone", text: "Gone", who: "me", check: [Step(t: "Sub", on: false)])]; let g0 = s.queue; s.change(g0[0].id) { $0.gone = true }
let (q2, _): (Answer, String) = try await door.post("/sync", Ask(changes: g0), to: c); let had = q2.state.tasks.first { $0.title == "Gone" }?.check?.count == 1; _ = s.take(q2); let del = s.queue.map(\.act) == ["delete"], (q3, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c)
ok("a new task that is deleted on its way is gone on the computer too", had && del && s.take(q3).isEmpty && !s.tasks.contains { $0.title == "Gone" }); s.queue = [Change(vault: "other", act: "add", title: "Other", text: "Other", who: "me")]

// goals of tasks, the daily notification, runs
do {
    let g0 = s.queue; s.queue.removeAll(); let gt = s.tasks.first { $0.id == "T-1" }!; ok("a task has no goal at the start", gt.goal == ""); var gj = gt; gj.goal = "k1"; _ = s.edit(gj, text: gj.title, when: gj.when, due: gj.due); ok("offline, the task shows its goal", s.tasks.first { $0.id == "T-1" }?.goal == "k1")
    let (r1, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); ok("the goal of a task arrives", s.take(r1).isEmpty && s.state?.tasks.first { $0.id == "T-1" }?.goal == "k1")
    var gd = Draft(s.parts().flatMap(\.list).first { $0.id == "T-1" }!); gd.goal = ""; _ = s.edit(gd.job, text: gd.job.title, when: gd.job.when, due: gd.job.due); let (r2, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); ok("the goal goes away again", s.take(r2).isEmpty && s.state?.tasks.first { $0.id == "T-1" }?.goal == "")
    s.queue = [Change(vault: v, act: "add", title: "Goaled", text: "Goaled", who: "me", goal: "k1")]; let a0 = s.queue; s.change(a0[0].id) { $0.text = "Goaled\nNote" }; let (r3, _): (Answer, String) = try await door.post("/sync", Ask(changes: a0), to: c); _ = s.take(r3); ok("a late change keeps the goal", s.queue.first?.goal == "k1"); let (r4, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); ok("and it arrives with it", s.take(r4).isEmpty && s.tasks.first { $0.title == "Goaled" }.map { $0.goal == "k1" && $0.memo == "Note" } == true)
    let del = s.tasks.first { $0.title == "Goaled" }!; let (r5, _): (Answer, String) = try await door.post("/sync", Ask(changes: [Change(vault: v, act: "delete", item: del.id, at: del.at, rev: del.rev)]), to: c); _ = s.take(r5)
    var q = p; q.queue = []; q.state!.tasks = [j("a", ""), j("b", day), j("g", "", "2027-01-08"), j("h", "2027-01-12", high: true), j("i", "someday")]; q.state!.tasks[1].private = true
    ok("the notification counts the tasks of the day and hides a private title", q.digest(day)?.text == "2 tasks: g, 1 more. 1 past the deadline." && q.digest(day)?.count == 2 && q.digest("2027-01-12")?.count == 3 && q.digest("2027-01-07") == nil)
    ok("the phone sees the runs", s.state?.runs?.contains { $0.id == "run-daily" } == true && s.state?.clients != nil); ok("the phone sees the open deals of the CRM, sorted by stage", s.state?.deals?.map(\.name) == ["Deal A", "Deal B"])
    let old = Change(vault: v, act: "run", item: "run-daily", at: "2026-01-01T00:00:00Z"); let (r6, _): (Answer, String) = try await door.post("/sync", Ask(changes: [old]), to: c); ok("a run that waited too long does not start", r6.results.first?.ok == false); s.queue = g0
}

// the open task
s.queue.removeAll(); let oe = s.parts().flatMap(\.list).first { $0.id == "T-1" }!; var d1 = Draft(oe); ok("an open task without a change stays the same", d1.job == oe.job)
d1.title = "  "; d1.memo = "One\nTwo\n"; d1.more = "Three"; ok("an empty title keeps the old one, and a line without Return counts", d1.job.title == oe.job.title && d1.job.memo == "One\nTwo" && d1.job.check?.map(\.t) == ["One", "Two", "Three"])
d1.title = "With note"; _ = s.edit(d1.job, text: d1.job.title, when: "", due: "", check: d1.job.check); ok("the list shows the note at once", s.tasks.first { $0.id == "T-1" }?.memo == "One\nTwo")
let (n1, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); ok("the note arrives", s.take(n1).isEmpty && s.state?.tasks.first { $0.id == "T-1" }?.memo == "One\nTwo")
s.queue = [Change(vault: v, act: "add", title: "Noted", text: "Noted\nFirst", who: "me")]; let m0 = s.queue; s.change(m0[0].id) { $0.text = "Noted\nSecond" }
let (n2, _): (Answer, String) = try await door.post("/sync", Ask(changes: m0), to: c); _ = s.take(n2); let (n3, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c)
ok("a note that changes on its way is right on the computer", s.take(n3).isEmpty && s.state?.tasks.first { $0.title == "Noted" }?.memo == "Second")
let back = s.tasks.first { $0.id == "T-1" }!; _ = s.edit(back, text: "Fourth", when: "", due: ""); let (n4, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); _ = s.take(n4); s.queue = [Change(vault: "other", act: "add", title: "Other", text: "Other", who: "me")]

// the order that the person makes by hand, on a copy of the state
do {
    var o = s; o.queue = []; let t = Day.today; func job(_ id: String, _ w: String, due: String = "", high: Bool = false) -> Job { Job(id: id, title: id, memo: "", when: w, time: "", due: due, repeats: false, private: false, at: id, rev: 1, eve: false, high: high, check: [], goal: "") }
    o.state!.tasks = [job("T-1", t), job("T-2", t), job("T-3", t), job("T-4", "someday"), job("T-5", "2999-01-01"), job("T-6", "2999-01-02"), job("T-7", t, due: t)]; o.state!.order = []
    func ids(_ k: Part.Kind) -> [String] { o.parts().first { $0.id == k }?.list.map(\.id) ?? [] }; func at(_ id: String) -> Int { Line.all(o.parts(), someday: true).firstIndex { $0.id == id }! }
    ok("without an order, the old rule counts", ids(.today) == ["T-7", "T-1", "T-2", "T-3"])
    let a = Line.drop(Line.all(o.parts(), someday: true), at("T-3"), at("T-1"))!; _ = o.sort(a.ids); ok("a task moves up in its part", a.part == .today && ids(.today) == ["T-7", "T-3", "T-1", "T-2"])
    let b = Line.drop(Line.all(o.parts(), someday: true), at("T-4"), at("T-1"))!; var j = b.entry.job; ok("a task from Someday goes to Today", b.part == .today && b.ids == ["T-7", "T-3", "T-4", "T-1", "T-2"] && j.move(to: b.part) && j.when == t)
    _ = o.edit(j, text: j.title, when: j.when, due: j.due); _ = o.sort(b.ids); ok("it stays in its place", ids(.today) == b.ids && o.queue.filter { $0.act == "order" }.count == 1)
    let c = Line.drop(Line.all(o.parts(), someday: true), at("T-1"), at("T-6") + 1)!; ok("a task between days takes the day above it", c.part == .later && c.day == "2999-01-02")
    var d = job("T-7", t, due: t); ok("a deadline of today stays in Today", !d.move(to: .someday) && d.when == t); var h = job("T-8", "", high: true); ok("a task leaves High priority", h.move(to: .evening) && h.high == false && h.part(t) == .evening)
}
let two = s.tasks.filter { $0.part(Day.today) == .any }.prefix(2).map(\.id); if two.count == 2 {
    var e = s.tasks.first { $0.id == two[1] }!; _ = e.move(to: .evening); _ = s.edit(e, text: e.title, when: e.when, due: e.due); _ = s.sort([two[1], two[0], "T-999"]); let (n5, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue.filter { $0.vault == v }), to: c)
    ok("the computer takes the order and the evening", s.take(n5).isEmpty && s.state?.order == [two[1], two[0]] && s.tasks.first { $0.id == two[1] }?.part(Day.today) == .evening)
} else { ok("there are two tasks for the order", false) }

let far0 = s.state?.cards.flatMap { $0.files ?? [] }.first
// over iCloud Drive: here a normal folder
let docs = URL(fileURLWithPath: CommandLine.arguments[2]).appendingPathComponent("Foki"), box = Box(token: c.token, documents: docs)
func wait(_ f: () -> Bool) async -> Bool { for _ in 0..<60 { if f() { return true }; try? await Task.sleep(for: .milliseconds(300)) }; return false }
let _: (Answer, String) = try await door.post("/sync", Ask(changes: [], cloud: "drive"), to: c)
ok("the computer leaves a copy in iCloud", await wait { ((try? box.get()) ?? nil)?.state.tasks.contains { $0.title == "Fourth" } == true })
let files = try FileManager.default.contentsOfDirectory(at: box.folder, includingPropertiesForKeys: nil); let raw = try Data(contentsOf: box.folder.appendingPathComponent("state.foki")); ok("a PDF is in iCloud too, encrypted", await wait { box.file(far0!.v)?.starts(with: Data("%PDF-".utf8)) == true }); let sealed = try FileManager.default.contentsOfDirectory(at: box.folder, includingPropertiesForKeys: nil).filter { $0.lastPathComponent.hasPrefix("file-") }; ok("nobody else reads it", sealed.count == 1 && (try? Data(contentsOf: sealed[0]))?.range(of: Data("JVBER".utf8)) == nil); ok("the copy is encrypted", files.contains { $0.lastPathComponent == "state.foki" } && raw.range(of: Data("Fourth".utf8)) == nil)
let strange = try? AES.GCM.open(AES.GCM.SealedBox(combined: raw), using: SymmetricKey(size: .bits256)); ok("another key does not open it, and another phone has another folder", strange == nil && Box(token: "x", documents: docs).folder != box.folder)
s.queue.append(Change(vault: v, act: "add", title: "From far away", text: "From far away", who: "me")); try box.put(.init(at: "2027-01-01T00:00:00Z", changes: s.queue))
var far: Answer?; ok("a task arrives over iCloud", await wait { far = (try? box.get()) ?? nil; return far?.state.tasks.contains { $0.title == "From far away" } == true }); _ = s.take(far!); ok("the phone gets the answer over iCloud", s.queue.map(\.title) == ["Other"])
let (o4, _): (Answer, String) = try await door.post("/sync", Ask(changes: [Change(vault: v, act: "add", title: "x", text: "x", who: "me")], cloud: ""), to: c); _ = s.take(o4); let count = s.tasks.count; _ = s.take(far!); ok("an old copy does not replace a new one", s.tasks.count == count)
ok("after the switch is off, the computer removes its file", !FileManager.default.fileExists(atPath: box.folder.path))
// a vault in iCloud Drive: the files go into its hidden folder
let root = URL(fileURLWithPath: CommandLine.arguments[2]), drive = root.lastPathComponent, deep = root.appendingPathComponent("Documents/Work/acme"), fm = FileManager.default
try fm.createDirectory(at: deep.appendingPathComponent(".foki"), withIntermediateDirectories: true); try fm.createDirectory(at: root.appendingPathComponent("Plain"), withIntermediateDirectories: true)
let pv = Place(deep, drive: drive)!, pp = Place(root.appendingPathComponent("Plain"), drive: drive)!
ok("the phone names the place of each folder", Place(root, drive: drive)!.name == "drive" && Place(root.appendingPathComponent("Foki"), drive: drive)!.name == "drive" && pv.name == "drive:Documents/Work/acme/.foki/phone" && pp.name == "drive:Plain/Foki" && Place(URL(fileURLWithPath: "/tmp/other"), drive: drive) == nil)
let vb = Box(token: c.token, documents: pv.folder), (o5, _): (Answer, String) = try await door.post("/sync", Ask(changes: [], cloud: pv.name), to: c)
ok("the computer uses the vault in iCloud Drive", o5.cloud == pv.name); ok("the copy is in the vault", await wait { ((try? vb.get()) ?? nil) != nil })
for bad in ["drive:../out/Foki", "drive:Documents/../../Foki", "drive:Nowhere/Foki", "drive:Documents/Work/acme", "drive:/Foki", "other"] { let (a, _): (Answer, String) = try await door.post("/sync", Ask(changes: [], cloud: bad), to: c); if a.cloud != pv.name { ok("the computer refuses " + bad, false) } }
ok("the computer refuses a place outside iCloud Drive", true)
let _: (Answer, String) = try await door.post("/sync", Ask(changes: [], cloud: pp.name), to: c); ok("another folder takes over, and the old one is empty", !fm.fileExists(atPath: vb.folder.path) && fm.fileExists(atPath: deep.appendingPathComponent(".foki").path))
let _: (Answer, String) = try await door.post("/sync", Ask(changes: [], cloud: ""), to: c)
c.token = String(repeating: "a", count: 43)
do { let _: (Answer, String) = try await door.post("/sync", Ask(changes: []), to: c); ok("a removed phone is told so", false) } catch { ok("a removed phone is told so", error as? DoorError == .removed) }
c.port = 9; do { let _: (Answer, String) = try await door.post("/sync", Ask(changes: []), to: c); ok("a computer that is away is not an error", false) } catch { ok("a computer that is away is not an error", error as? DoorError == .away) }
exit(bad == 0 ? 0 : 1)
