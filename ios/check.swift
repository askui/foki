// Uses the code of the app (Core.swift) against a real Foki server on this Mac. `scripts/phonetest.mjs` starts it.
import Foundation
var bad = 0
func ok(_ n: String, _ v: Bool) { print((v ? "ok   " : "FAIL ") + n); if !v { bad += 1 } }
struct Ask: Encodable { var changes: [Change] }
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
ok("the cards are there", s.cards.map(\.id) == ["A-1", "A-2"] && s.tasks.map(\.id) == ["T-1"])
let v = w.state.vault.id, x = s.cards[0]
s.queue = [Change(vault: v, act: "approve", item: x.id, title: x.title, at: x.at, rev: x.rev), Change(vault: v, act: "approve", item: "A-2", title: "Mail", at: s.cards[1].at, rev: 1), Change(vault: v, act: "add", title: "Buy paper", text: "Buy paper", who: "me")]
ok("a decided card leaves the phone at once", s.cards.isEmpty && s.added.count == 1)
let file = try JSONEncoder().encode(s); s = try JSONDecoder().decode(Saved.self, from: file); ok("the queue survives a restart of the app", s.queue.count == 3)
let again = s.queue
let (a, _): (Answer, String) = try await door.post("/sync", Ask(changes: s.queue), to: c); let no = s.take(a)
ok("the computer takes the decision and the task, and refuses a message", no.count == 1 && no[0].0.item == "A-2" && s.queue.isEmpty && s.cards.map(\.id) == ["A-2"] && s.tasks.count == 2)
let (b, _): (Answer, String) = try await door.post("/sync", Ask(changes: again), to: c); ok("the same changes again do nothing", b.state.tasks.count == 2)
c.token = String(repeating: "a", count: 43)
do { let _: (Answer, String) = try await door.post("/sync", Ask(changes: []), to: c); ok("a removed phone is told so", false) } catch { ok("a removed phone is told so", error as? DoorError == .removed) }
c.port = 9; do { let _: (Answer, String) = try await door.post("/sync", Ask(changes: []), to: c); ok("a computer that is away is not an error", false) } catch { ok("a computer that is away is not an error", error as? DoorError == .away) }
exit(bad == 0 ? 0 : 1)
