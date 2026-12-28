import SwiftUI

@main struct FokiApp: App {
    @StateObject private var m = Model()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            Group { if m.computer == nil { PairView() } else { MainView() } }
                .environmentObject(m).tint(.primary)
                .overlay { if phase != .active { Color(.systemBackground).ignoresSafeArea() } } // the app switcher shows no card
        }.onChange(of: phase, initial: true) { _, p in p == .active ? m.start() : m.stop() }
    }
}

struct MainView: View {
    @EnvironmentObject var m: Model
    var body: some View {
        VStack(spacing: 0) { Status(); TabView {
            DecideView().tabItem { Label("Decide", systemImage: "square.stack") }.badge(m.cards.count)
            ListView().tabItem { Label("List", systemImage: "checkmark.circle") }
            NumbersView().tabItem { Label("Numbers", systemImage: "chart.bar") }
            GoalsView().tabItem { Label("Goals", systemImage: "flag") }
            PhoneView().tabItem { Label("Phone", systemImage: "iphone") }
        } }
        .alert("Foki", isPresented: Binding(get: { !m.message.isEmpty }, set: { if !$0 { m.message = "" } })) { Button("OK") { m.message = "" } } message: { Text(m.message) }
    }
}

/// One line: is the computer there, and what waits for it. "Undo" shows here after a decision.
struct Status: View {
    @EnvironmentObject var m: Model
    var body: some View {
        let n = m.saved.queue.count
        HStack {
            if let c = m.last { Text(label(c.act)).lineLimit(1); Spacer(); Button("Undo") { withAnimation { m.undo() } }.fontWeight(.semibold) }
            else { Text(m.near ? "Connected" : "Your computer is away" + (n > 0 ? ". \(n) \(n == 1 ? "change waits" : "changes wait")." : "")); Spacer(); if let v = m.saved.state?.vault.name { Text(v).lineLimit(1) } }
        }.font(.footnote).foregroundStyle(m.last == nil ? .secondary : .primary).padding(.horizontal, 16).padding(.vertical, 8).background(Color(.systemBackground))
    }
    func label(_ a: String) -> String { ["approve": "Approved.", "draft": "An agent makes the draft.", "reject": "Rejected.", "change": "An agent changes it.", "file": "Filed.", "finish": "Done.", "add": "Added."][a] ?? "Saved." }
}

struct DecideView: View {
    @EnvironmentObject var m: Model
    @State private var off: CGSize = .zero
    @State private var ask: Ask?
    struct Ask: Identifiable { var card: Card, act: String; var id: String { card.id + act } }
    var body: some View {
        VStack(spacing: 14) {
            if let x = m.cards.first {
                ZStack {
                    if m.cards.count > 1 { CardView(x: m.cards[1]).scaleEffect(0.96).offset(y: 10).opacity(0.6).allowsHitTesting(false).accessibilityHidden(true) }
                    CardView(x: x).id(x.id).offset(x: off.width).rotationEffect(.degrees(off.width / 30))
                        .overlay(alignment: off.width > 0 ? .topLeading : .topTrailing) { if abs(off.width) > 30 { Text(off.width > 0 ? yes(x) : no(x)).font(.headline).padding(12).background(.background, in: Capsule()).padding(16) } }
                        .simultaneousGesture(DragGesture(minimumDistance: 24).onChanged { g in if abs(g.translation.width) > abs(g.translation.height) { off = g.translation } }.onEnded { g in
                            let w = off.width; if w > 110 { go(x, true) } else if w < -110 { go(x, false) } else { withAnimation(.spring) { off = .zero } } })
                }
                if x.sends { Text(x.mail == true ? "The draft goes to nobody. You send it in Gmail." : "This card sends a message. Approve it on your computer.").font(.footnote).foregroundStyle(.secondary) }
                HStack(spacing: 10) {
                    Button(no(x)) { go(x, false) }.buttonStyle(Quiet())
                    if x.state != "finished" { Button(x.you && x.state == "open" ? "Agent" : "Change") { ask = Ask(card: x, act: "change") }.buttonStyle(Quiet()) }
                    Button(yes(x)) { go(x, true) }.buttonStyle(Main()).disabled(x.sends && x.mail != true)
                }
            } else { Spacer(); Text("Nothing to decide").font(.title2.bold()); Text(m.near ? "New cards show here." : "The phone gets new cards when your computer is near.").foregroundStyle(.secondary).multilineTextAlignment(.center); Spacer() }
        }.padding(.horizontal, 16).padding(.bottom, 12).background(Color(.systemGroupedBackground))
        .sheet(item: $ask) { a in NoteView(title: a.act == "approve" ? a.card.needsNote : a.act == "reject" ? "Why not?" : a.card.state == "finished" ? "What is wrong?" : "What must change?", need: a.act != "reject") { t in m.decide(a.card, a.act, note: t) }.presentationDetents([.medium, .large]) }
    }
    func yes(_ x: Card) -> String { x.state == "finished" ? "Got it" : x.state == "stuck" ? "I did it" : x.you ? "Done" : x.mail == true ? "Draft" : "Approve" }
    func no(_ x: Card) -> String { x.state == "finished" ? "Wrong" : "Reject" }
    func go(_ x: Card, _ right: Bool) {
        let back = { withAnimation(.spring) { off = .zero } }
        if right, x.sends, x.mail != true { return back() }
        if right, !x.needsNote.isEmpty, x.state == "open" { back(); ask = Ask(card: x, act: "approve"); return }
        if !right, x.state == "finished" { back(); ask = Ask(card: x, act: "change"); return }
        withAnimation(.easeOut(duration: 0.2)) { off = CGSize(width: right ? 700 : -700, height: 0) } completion: { m.decide(x, right ? (x.state == "finished" ? "file" : x.mail == true ? "draft" : "approve") : "reject"); off = .zero }
    }
}

struct CardView: View {
    let x: Card
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text([x.state == "finished" ? "Finished" : x.state == "stuck" ? "Needs your step" : x.type, x.due.isEmpty ? "" : "due " + x.due, x.private ? "private" : ""].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(!x.due.isEmpty && x.due < Day.today ? Color.red : .secondary)
                Text(x.title).font(.title2.bold()).fixedSize(horizontal: false, vertical: true)
                if !x.sub.isEmpty { Text(x.sub).foregroundStyle(.secondary) }
                if !x.result.isEmpty { Text(x.result) }
                ForEach(x.facts, id: \.self) { f in HStack(alignment: .top) { Text(f.k).foregroundStyle(.secondary); Spacer(); Text(f.v).multilineTextAlignment(.trailing) }.font(.subheadline) }
                part("What happens", x.after == x.title ? "" : x.after); part("Why", x.why); part("Text", x.draft)
                if let u = URL(string: x.link), !x.link.isEmpty { Link("Open " + (u.host ?? "link"), destination: u).underline() }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(22)
        }.scrollBounceBehavior(.basedOnSize).background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22)).clipShape(RoundedRectangle(cornerRadius: 22)).shadow(color: .black.opacity(0.07), radius: 14, y: 5)
    }
    @ViewBuilder func part(_ t: String, _ s: String) -> some View { if !s.isEmpty, x.state != "finished" { VStack(alignment: .leading, spacing: 4) { Text(t).font(.footnote).foregroundStyle(.secondary); Text(s).contextMenu { Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = s } } } } }
}

struct NoteView: View {
    let title: String, need: Bool, done: (String) -> Void
    @State private var text = ""
    @FocusState private var on: Bool
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(title).font(.title3.bold()); TextField("Write it here", text: $text, axis: .vertical).lineLimit(3...10).focused($on)
            Spacer(); HStack { Button("Cancel") { dismiss() }.buttonStyle(Quiet()); Button("Send") { dismiss(); done(text.trimmingCharacters(in: .whitespacesAndNewlines)) }.buttonStyle(Main()).disabled(need && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
        }.padding(22).onAppear { on = true }
    }
}

struct ListView: View {
    @EnvironmentObject var m: Model
    @State private var text = ""
    @State private var agent = false
    @FocusState private var on: Bool
    var body: some View {
        VStack(spacing: 0) {
            List {
                ForEach(m.saved.added) { c in HStack(alignment: .top, spacing: 12) { Image(systemName: "arrow.up.circle").font(.title3); VStack(alignment: .leading, spacing: 2) { Text(c.title); Text(c.who == "agent" ? "An agent starts when your computer has it" : "Your computer gets it").font(.footnote).foregroundStyle(.secondary) } } }
                ForEach(m.tasks) { x in HStack(alignment: .top, spacing: 12) {
                    Button { withAnimation { m.finish(x) } } label: { Image(systemName: x.repeats ? "repeat.circle" : "circle").font(.title3) }.buttonStyle(.plain).disabled(x.repeats).accessibilityLabel("Done: " + x.title)
                    VStack(alignment: .leading, spacing: 2) { Text(x.title); let s = [x.when == "someday" ? "Someday" : x.when, x.time, x.due.isEmpty ? "" : "deadline " + x.due].filter { !$0.isEmpty }.joined(separator: " · "); if !s.isEmpty { Text(s).font(.footnote).foregroundStyle(!x.due.isEmpty && x.due < Day.today ? Color.red : .secondary) } }
                } }
                if m.tasks.isEmpty, m.saved.added.isEmpty { Text("No open tasks.").foregroundStyle(.secondary) }
            }.listStyle(.plain).scrollDismissesKeyboard(.immediately).simultaneousGesture(TapGesture().onEnded { on = false })
            HStack(spacing: 10) {
                TextField("Write what you need", text: $text, axis: .vertical).lineLimit(1...4).focused($on)
                if on { Button { on = false } label: { Image(systemName: "keyboard.chevron.compact.down") }.foregroundStyle(.secondary).accessibilityLabel("Close the keyboard") }
                Button(agent ? "Agent" : "Me") { agent.toggle() }.font(.subheadline).foregroundStyle(.secondary).accessibilityLabel("Who does it: " + (agent ? "an agent" : "me"))
                Button { let t = text.trimmingCharacters(in: .whitespacesAndNewlines); text = ""; on = false; withAnimation { m.write(t, agent: agent) } } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }.disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty).accessibilityLabel("Add")
            }.padding(.leading, 18).padding(.trailing, 8).padding(.vertical, 8).background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 24)).padding(12)
        }
    }
}

/// The main numbers of each part. A press shows where a number comes from.
struct NumbersView: View {
    @EnvironmentObject var m: Model
    @State private var open: String?
    var body: some View {
        let all = m.saved.state?.numbers ?? []
        List {
            ForEach(all) { g in Section(g.title) { ForEach(g.rows, id: \.self) { r in
                let id = g.id + "|" + r.k
                Button { withAnimation { open = open == id ? nil : id } } label: { VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline) { Text(r.k).foregroundStyle(.secondary); Spacer(minLength: 16); Text(r.v).fontWeight(.semibold).monospacedDigit().multilineTextAlignment(.trailing) }
                    if open == id { Text([r.s, r.at.isEmpty ? "" : "Value of " + r.at].filter { !$0.isEmpty }.joined(separator: "\n")).font(.footnote).foregroundStyle(.secondary) }
                }.contentShape(Rectangle()) }.buttonStyle(.plain)
            } } }
            if all.isEmpty { Text("The numbers come with the next contact to your computer.").foregroundStyle(.secondary) }
        }.listStyle(.plain)
    }
}

struct GoalsView: View {
    @EnvironmentObject var m: Model
    var body: some View {
        List {
            if let v = m.saved.state?.vision, !v.isEmpty { Section("Vision") { Text(v).font(.title3.bold()) } }
            ForEach(m.saved.state?.goals ?? []) { g in Section(g.id == "end" ? "Goal for 1 year" : "Objective") { Text(g.text).fontWeight(.semibold); ForEach(g.results) { r in VStack(alignment: .leading, spacing: 2) { Text(r.name); Text((r.value.isEmpty ? "Not measured" : r.value) + " → " + r.target + (r.by.isEmpty ? "" : " by " + r.by)).font(.footnote).foregroundStyle(.secondary) } } } }
            if (m.saved.state?.goals ?? []).isEmpty { Text("Set your goals on your computer.").foregroundStyle(.secondary) }
        }.listStyle(.plain)
    }
}

struct PhoneView: View {
    @EnvironmentObject var m: Model
    @State private var sure = false
    var body: some View {
        List {
            Section { LabeledContent("Computer", value: m.near ? "Connected" : "Away"); if let d = m.saved.synced { LabeledContent("Last copy") { Text(d, format: .dateTime.day().month().hour().minute()) } }; LabeledContent("Waiting changes", value: "\(m.saved.queue.count)") } footer: { Text("The copy is only on this phone. The phone talks to your computer in the same Wi-Fi and to nothing else. Agents, tools and settings stay on the computer.") }
            Section { Button("Disconnect this phone", role: .destructive) { sure = true } } footer: { Text("This deletes the copy on the phone\(m.saved.queue.isEmpty ? "" : " and the changes that wait"). Remove the phone also in Foki on your computer: Settings, General.") }
        }.confirmationDialog("Disconnect this phone?", isPresented: $sure, titleVisibility: .visible) { Button("Disconnect", role: .destructive) { m.forget() } }
    }
}

struct Main: ButtonStyle { @Environment(\.isEnabled) var on; func makeBody(configuration c: Configuration) -> some View { c.label.fontWeight(.semibold).frame(maxWidth: .infinity).padding(.vertical, 14).foregroundStyle(Color(.systemBackground)).background(Color.primary.opacity(on ? (c.isPressed ? 0.7 : 1) : 0.25), in: Capsule()) } }
struct Quiet: ButtonStyle { func makeBody(configuration c: Configuration) -> some View { c.label.frame(maxWidth: .infinity).padding(.vertical, 14).background(Color(.tertiarySystemFill).opacity(c.isPressed ? 0.6 : 1), in: Capsule()) } }
