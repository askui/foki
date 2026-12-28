import SwiftUI
import UniformTypeIdentifiers

@main struct FokiApp: App {
    @StateObject private var m = Model()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            Group { if m.computer == nil { PairView() } else { MainView() } }
                .environmentObject(m).tint(.primary)
                .overlay { if phase != .active { Color(.systemBackground).ignoresSafeArea() } } // the app switcher shows no card
        }.onChange(of: phase, initial: true) { _, p in p == .active ? m.start() : p == .background ? m.leave() : () }
    }
}

struct MainView: View {
    @EnvironmentObject var m: Model
    var body: some View {
        VStack(spacing: 0) { Status(); TabView {
            DecideView().tabItem { Label("Decide", systemImage: "square.stack") }.badge(m.cards.count)
            ListView().tabItem { Label("To do", systemImage: "checkmark.circle") }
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
            if m.open != nil { Text("Changes save when you close the task").lineLimit(1); Spacer(); Button("Done") { withAnimation { m.close() } }.fontWeight(.semibold).foregroundStyle(Color.primary) }
            else if let c = m.last { Text(label(c)).lineLimit(1); Spacer(); Button("Undo") { withAnimation { m.undo() } }.fontWeight(.semibold) }
            else { Text((m.near ? "Connected" : m.root != nil ? "Over iCloud" + (m.saved.synced.map { ", " + ($0.formatted(Calendar.current.isDateInToday($0) ? .dateTime.hour().minute() : .dateTime.day().month().hour().minute())) } ?? "") : "Offline") + (n > 0 && m.last == nil ? " · \(n) \(n == 1 ? "change waits" : "changes wait")" : "")).lineLimit(1); Spacer(); if let v = m.saved.state?.vault.name { Text(v).lineLimit(1) } }
        }.font(.footnote).foregroundStyle(m.last == nil ? .secondary : .primary).padding(.horizontal, 16).padding(.vertical, 8).background(Color(.systemBackground))
    }
    func label(_ c: Change) -> String { c.gone == true ? "Deleted." : c.done == true ? "Done." : (c.n ?? 0) > 0 ? "Changed." : ["delete": "Deleted.", "approve": "Approved.", "draft": "An agent makes the draft.", "reject": "Rejected.", "change": "An agent changes it.", "file": "Filed.", "finish": "Done.", "add": "Added.", "edit": "Changed.", "measure": "Saved."][c.act] ?? "Saved." }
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
                if let t = x.trail { (Text(Image(systemName: x.state == "finished" ? "checkmark" : x.state == "stuck" ? "exclamationmark.circle" : "arrow.uturn.left")) + Text("  " + t.k + "  ").fontWeight(.semibold) + Text(t.v).foregroundStyle(.secondary)).font(.subheadline).lineLimit(3).frame(maxWidth: .infinity, alignment: .leading).padding(12).background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12)) }
                Text([x.trail != nil ? x.type : x.state == "finished" ? "Finished" : x.state == "stuck" ? "Needs your step" : x.type, x.due.isEmpty ? "" : "due " + x.due, x.private ? "private" : ""].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(!x.due.isEmpty && x.due < Day.today ? Color.red : .secondary)
                Text(x.title).font(.title2.bold()).fixedSize(horizontal: false, vertical: true)
                if !x.sub.isEmpty { Text(x.sub).foregroundStyle(.secondary) }
                if let f = x.from { DisclosureGroup { Text(f.v.isEmpty ? "This is done." : f.v).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6) } label: { VStack(alignment: .leading, spacing: 2) { Text("Follows from").font(.footnote).foregroundStyle(.secondary); Text(f.k).font(.subheadline).multilineTextAlignment(.leading) } } }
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

/// The tasks of the person in parts: high priority, today, later. A press on the circle finishes a task, and a press on the text opens it in its place. A press beside it closes it.
struct ListView: View {
    @EnvironmentObject var m: Model
    @State private var text = ""
    @State private var agent = false
    @FocusState private var on: Bool
    @State private var box: CGRect = .zero         // the size of the open task
    @State private var wide: Set<String> = []      // these tasks show their subtasks
    @State private var someday = false
    var body: some View {
        let parts = m.saved.parts(), agents = m.saved.added.filter { $0.who == "agent" }
        let open = m.open.flatMap { id in parts.contains { p in (p.id != .someday || someday) && p.list.contains { $0.id == id } } ? id : nil }
        NavigationStack { ScrollViewReader { s in
            List {
                Text("To do").font(.largeTitle.bold()).frame(maxWidth: .infinity, alignment: .leading).modifier(Rest(off: open != nil, tap: close)).listRowSeparator(.hidden).accessibilityAddTraits(.isHeader)
                ForEach(parts) { p in Section {
                    if p.id != .someday || someday { ForEach(p.list) { e in
                        if e.id == open { card(e, { show(s, e.id, .bottom) }, { show(s, e.id, nil) }) } else { Group { line(e, p.id); if wide.contains(e.id) { steps(e) } }.modifier(Rest(off: open != nil, tap: close)) }
                    } }
                } header: { head(p).modifier(Rest(off: open != nil, tap: close)) }.listSectionSeparator(.hidden) }
                if !agents.isEmpty { Section { ForEach(agents) { c in HStack(alignment: .firstTextBaseline, spacing: 12) { Image(systemName: "arrow.up.circle").font(.title3); VStack(alignment: .leading, spacing: 2) { Text(c.title); Text("Starts when your computer has it").font(.footnote).foregroundStyle(.secondary) } }.swipeActions { Button("Delete", role: .destructive) { withAnimation { m.change(c) { $0.gone = true } } } } } } header: { Text("For an agent").font(.title3.bold()).foregroundStyle(Color.primary).textCase(nil) }.listSectionSeparator(.hidden) }
                if parts.isEmpty, agents.isEmpty { Text("Nothing is open. Write what you need in the field below.").foregroundStyle(.secondary).listRowSeparator(.hidden) }
                if open != nil { Color.clear.frame(height: 420).modifier(Rest(off: true, tap: close)).listRowSeparator(.hidden) }
            }.listStyle(.plain).listSectionSpacing(0).environment(\.defaultMinListRowHeight, 36).scrollDismissesKeyboard(.immediately).simultaneousGesture(TapGesture().onEnded { on = false }, including: open == nil ? .all : .subviews)   // it would block the calendar of the open task
           .toolbar(.hidden, for: .navigationBar)
            .safeAreaInset(edge: .bottom, spacing: 0) { if open == nil { field } }
            .onChange(of: open) { _, id in if let id { show(s, id, nil) } }
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in if let open, box.height < 380 { show(s, open, nil) } }   // a longer card does not fit above the keyboard
        } }.onDisappear { m.close() }
    }
    /// The rest of the list while a task is open: quiet, and a press closes the task.
    struct Rest: ViewModifier {
        let off: Bool, tap: () -> Void
        func body(content: Content) -> some View { content.opacity(off ? 0.35 : 1).allowsHitTesting(!off).overlay { if off { Color.clear.contentShape(Rectangle()).onTapGesture(perform: tap).accessibilityHidden(true) } } }
    }
    func close() { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil); withAnimation { m.close() } }
    func show(_ s: ScrollViewProxy, _ id: String, _ a: UnitPoint?) { Task { try? await Task.sleep(for: .milliseconds(300)); withAnimation { s.scrollTo(id, anchor: a) } } }
    func card(_ e: Entry, _ grew: @escaping () -> Void, _ fit: @escaping () -> Void) -> some View {
        TaskCard(box: m.draft ?? Sheet(Draft(e)), close: close, grew: grew).onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { let more = $0.height > box.height + 1; box = $0; if more, $0.height < 380 { fit() } }.id(e.id)
            .listRowInsets(EdgeInsets(top: 8, leading: 6, bottom: 12, trailing: 6)).listRowSeparator(.hidden)
    }
    @ViewBuilder func head(_ p: Part) -> some View {
        let t = HStack(alignment: .firstTextBaseline, spacing: 8) { Text(p.id.rawValue).font(.title3.bold()).foregroundStyle(Color.primary); Text("\(p.list.count)").font(.subheadline).foregroundStyle(.secondary); Spacer(); if p.id == .someday { Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(.secondary).rotationEffect(.degrees(someday ? 90 : 0)) } }.textCase(nil).padding(.vertical, 4).contentShape(Rectangle())
        if p.id == .someday { Button { withAnimation { someday.toggle() } } label: { t }.buttonStyle(.plain).accessibilityHint(someday ? "Closes this part" : "Opens this part") } else { t }
    }
    func line(_ e: Entry, _ k: Part.Kind) -> some View {
        let x = e.job, late = !x.due.isEmpty && x.due < Day.today, c = x.check ?? []
        let s = [x.high == true && k != .high ? "High priority" : "", k == .later ? Day.name(x.when) : k == .high && x.eve == true && x.when == Day.today ? "This evening" : k == .high && x.when == Day.today ? "Today" : "", k == .someday ? "" : x.time, x.due.isEmpty ? "" : late ? "Deadline was " + Day.name(x.due) : "Deadline " + Day.name(x.due), x.repeats ? "Repeats" : "", x.memo.isEmpty ? "" : "Note", e.new == nil ? "" : "Not sent yet"].filter { !$0.isEmpty }.joined(separator: " · ")
        return HStack(alignment: .firstTextBaseline, spacing: 12) {
            Button { withAnimation { m.finish(e) } } label: { Image(systemName: x.repeats ? "repeat.circle" : "circle").font(.title3) }.buttonStyle(.plain).disabled(x.repeats).accessibilityLabel("Done: " + x.title)
            VStack(alignment: .leading, spacing: 2) { Text(x.title); if !s.isEmpty { Text(s).font(.footnote).foregroundStyle(late ? Color.red : .secondary) } }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle()).onTapGesture { if !on { withAnimation { m.show(e) } } }.accessibilityAddTraits(.isButton)
            if !c.isEmpty { Button { withAnimation { if wide.remove(e.id) == nil { wide.insert(e.id) } } } label: { HStack(spacing: 4) { Text("\(c.filter(\.on).count)/\(c.count)").monospacedDigit(); Image(systemName: "chevron.right").rotationEffect(.degrees(wide.contains(e.id) ? 90 : 0)) }.font(.footnote).foregroundStyle(.secondary).padding(.vertical, 6).padding(.leading, 8).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("\(c.filter(\.on).count) of \(c.count) subtasks are done. " + (wide.contains(e.id) ? "Hide them" : "Show them")) }
        }
        .swipeActions(edge: .trailing) { Button("Delete", role: .destructive) { withAnimation { m.delete(e) } } }
        .swipeActions(edge: .leading) { if m.rich { Button(x.high == true ? "Normal" : "High priority") { withAnimation { m.set(e) { $0.high = x.high != true } } }.tint(.gray) } }
        .contextMenu {
            Button("Today", systemImage: "sun.max") { plan(e, Day.today) }; Button("Tomorrow", systemImage: "sunrise") { plan(e, Day.text(Date().addingTimeInterval(86400))) }; Button("Someday", systemImage: "archivebox") { plan(e, "someday") }
            if !x.when.isEmpty { Button("No day", systemImage: "calendar.badge.minus") { plan(e, "") } }
            if m.rich { Button(x.high == true ? "Normal priority" : "High priority", systemImage: "exclamationmark") { withAnimation { m.set(e) { $0.high = x.high != true } } } }
            Divider(); Button("Delete", systemImage: "trash", role: .destructive) { withAnimation { m.delete(e) } }
        }
    }
    func steps(_ e: Entry) -> some View {
        ForEach(Array((e.job.check ?? []).enumerated()), id: \.offset) { i, c in
            Button { withAnimation { m.set(e) { $0.check?[i].on.toggle() } } } label: { HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: c.on ? "checkmark.circle.fill" : "circle"); Text(c.t).strikethrough(c.on).frame(maxWidth: .infinity, alignment: .leading) }.font(.subheadline).foregroundStyle(c.on ? .secondary : .primary).contentShape(Rectangle()) }.buttonStyle(.plain).padding(.leading, 34).listRowSeparator(.hidden).accessibilityLabel(c.t).accessibilityValue(c.on ? "Done" : "Open")
        }
    }
    func plan(_ e: Entry, _ day: String) { withAnimation { m.set(e) { if $0.when != day { $0.when = day; $0.eve = false } } } }
    var field: some View {
        HStack(spacing: 10) {
            TextField("Write what you need", text: $text, axis: .vertical).lineLimit(1...4).focused($on)
            if on { Button { on = false } label: { Image(systemName: "keyboard.chevron.compact.down") }.foregroundStyle(.secondary).accessibilityLabel("Close the keyboard") }
            Button(agent ? "Agent" : "Me") { agent.toggle() }.font(.subheadline).foregroundStyle(.secondary).accessibilityLabel("Who does it: " + (agent ? "an agent" : "me"))
            Button { let t = text.trimmingCharacters(in: .whitespacesAndNewlines); text = ""; on = false; withAnimation { m.write(t, agent: agent) } } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }.disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty).accessibilityLabel("Add")
        }.padding(.leading, 18).padding(.trailing, 8).padding(.vertical, 8).background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 24)).padding(12).background(Color(.systemBackground))
    }
}

/// A field that keeps the keyboard after "Return". The field of SwiftUI closes it for a moment, and fast letters get lost. It corrects nothing itself: after "Return" iOS replaces whole lines.
struct LineField: UIViewRepresentable {
    let hint: String, focus: Int        // a new number opens the keyboard
    @Binding var text: String
    let enter: () -> Void
    final class Coordinator: NSObject, UITextFieldDelegate {
        var f: LineField, focus = 0
        init(_ f: LineField) { self.f = f }
        @objc func typed(_ v: UITextField) { f.text = v.text ?? "" }
        func textFieldShouldReturn(_ v: UITextField) -> Bool { f.text = v.text ?? ""; if f.text.trimmingCharacters(in: .whitespaces).isEmpty { v.resignFirstResponder() } else { f.enter(); v.text = "" }; return false }
    }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> UITextField {
        let v = UITextField(); v.placeholder = hint; v.font = .preferredFont(forTextStyle: .body); v.adjustsFontForContentSizeCategory = true; v.returnKeyType = .next; v.autocorrectionType = .no; v.inlinePredictionType = .no; v.delegate = context.coordinator
        v.addTarget(context.coordinator, action: #selector(Coordinator.typed(_:)), for: .editingChanged); v.setContentHuggingPriority(.required, for: .vertical); v.setContentCompressionResistancePriority(.defaultLow, for: .horizontal); return v
    }
    func updateUIView(_ v: UITextField, context: Context) { let c = context.coordinator; c.f = self; if c.focus != focus { c.focus = focus; DispatchQueue.main.async { v.becomeFirstResponder() } }; if !v.isFirstResponder, v.text != text { v.text = text } }
}

/// A text of one or more lines in a list. The field of SwiftUI closes the keyboard there after "Return", and the next line gets lost.
struct TextArea: UIViewRepresentable {
    let hint: String, style: UIFont.TextStyle, color: UIColor
    @Binding var text: String
    var enter: (() -> Void)? = nil      // with this, "Return" does not start a new line
    final class Coordinator: NSObject, UITextViewDelegate {
        var f: TextArea
        init(_ f: TextArea) { self.f = f }
        func textViewDidChange(_ v: UITextView) { v.subviews.first { $0 is UILabel }?.isHidden = !v.text.isEmpty; f.text = v.text; v.invalidateIntrinsicContentSize() }
        func textView(_ v: UITextView, shouldChangeTextIn r: NSRange, replacementText t: String) -> Bool { guard let enter = f.enter, t == "\n" else { return true }; v.resignFirstResponder(); enter(); return false }
    }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> UITextView {
        let v = UITextView(), l = UILabel(), font = UIFont.preferredFont(forTextStyle: style); v.isScrollEnabled = false; v.backgroundColor = .clear; v.textContainerInset = .zero; v.textContainer.lineFragmentPadding = 0; v.font = font; v.adjustsFontForContentSizeCategory = true; v.textColor = color; v.accessibilityLabel = hint
        v.text = text; if enter != nil { v.returnKeyType = .done }; v.delegate = context.coordinator; v.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        l.text = hint; l.font = font; l.adjustsFontForContentSizeCategory = true; l.textColor = .placeholderText; l.isAccessibilityElement = false; l.isHidden = !text.isEmpty; l.translatesAutoresizingMaskIntoConstraints = false; v.addSubview(l); NSLayoutConstraint.activate([l.topAnchor.constraint(equalTo: v.topAnchor), l.leadingAnchor.constraint(equalTo: v.leadingAnchor)]); return v
    }
    func updateUIView(_ v: UITextView, context: Context) { context.coordinator.f = self; if !v.isFirstResponder, v.text != text { v.text = text; v.subviews.first { $0 is UILabel }?.isHidden = !text.isEmpty } }
    func sizeThatFits(_ p: ProposedViewSize, uiView v: UITextView, context: Context) -> CGSize? { guard let w = p.width, w > 0, w < 10000 else { return nil }; return CGSize(width: w, height: ceil(v.sizeThatFits(CGSize(width: w, height: .greatestFiniteMagnitude)).height)) }
}

/// The open task in its place in the list: title, note, subtasks, and one row for the day, the deadline and the priority. It saves when it closes.
struct TaskCard: View {
    enum Pick { case day, due }
    @EnvironmentObject var m: Model
    @ObservedObject var box: Sheet
    @State private var pick: Pick?
    @State private var adding = 0       // counts the presses on the sign for subtasks
    let close: () -> Void, grew: () -> Void
    var d: Draft { get { box.d } nonmutating set { box.d = newValue } }
    var body: some View {
        let x = d.e.job
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                Button { let e = d.e; withAnimation { m.close(); m.finish(e) } } label: { Image(systemName: x.repeats ? "repeat.circle" : "circle").font(.title3) }.buttonStyle(.plain).disabled(x.repeats).accessibilityLabel("Done: " + d.title)
                TextArea(hint: "Task", style: .body, color: .label, text: $box.d.title, enter: close).padding(.top, 1)
            }
            Group { if m.notes(d.e) { TextArea(hint: "Notes", style: .subheadline, color: .secondaryLabel, text: $box.d.memo) } else if !d.memo.isEmpty { Text(d.memo) } }.font(.subheadline).foregroundStyle(.secondary).padding(.leading, 34)
            if m.rich, !d.rows.isEmpty || adding > 0 { VStack(alignment: .leading, spacing: 0) {
                ForEach($box.d.rows) { $r in HStack(spacing: 10) {
                    Button { withAnimation { r.on.toggle() } } label: { Image(systemName: r.on ? "checkmark.circle.fill" : "circle").frame(minWidth: 24, minHeight: 36, alignment: .leading).contentShape(Rectangle()) }.buttonStyle(.plain).foregroundStyle(r.on ? .secondary : .primary).accessibilityLabel((r.on ? "Open again: " : "Done: ") + r.t)
                    TextField("Subtask", text: $r.t).strikethrough(r.on).foregroundStyle(r.on ? .secondary : .primary)
                    Button { let id = r.id; withAnimation { d.rows.removeAll { $0.id == id } } } label: { Image(systemName: "xmark").font(.caption).frame(width: 32, height: 36).contentShape(Rectangle()) }.buttonStyle(.plain).foregroundStyle(.tertiary).accessibilityLabel("Remove: " + r.t)
                }; Divider() }
                if d.rows.count < 50 { HStack(spacing: 10) { Image(systemName: "plus").foregroundStyle(.tertiary).frame(width: 24, alignment: .leading); LineField(hint: "Add a subtask", focus: adding, text: $box.d.more) { d.add() } }.frame(minHeight: 36) }
            }.font(.subheadline).padding(.leading, 34) }
            if pick == .day { date($box.d.when) } else if pick == .due { date($box.d.due) }
            HStack(spacing: 2) {
                if !d.when.isEmpty { days { Label(d.when == "someday" ? "Someday" : x.eve == true && d.when == x.when ? "This evening" : Day.name(d.when) + (d.when == x.when && !x.time.isEmpty ? " " + x.time : ""), systemImage: d.when == "someday" ? "archivebox" : d.when == Day.today ? "star.fill" : "calendar") } }
                if !d.due.isEmpty { dues { Label(Day.name(d.due), systemImage: "flag.fill") }.foregroundStyle(d.due < Day.today ? Color.red : .primary).accessibilityLabel("Deadline " + Day.name(d.due)) }
                Spacer(minLength: 0)
                if d.when.isEmpty { days { Image(systemName: "calendar") }.accessibilityLabel("Day") }
                if m.rich {
                    if d.rows.isEmpty { Button { adding += 1 } label: { sign("checklist") }.accessibilityLabel("Add subtasks") }
                    Button { d.high.toggle() } label: { sign(d.high ? "exclamationmark.circle.fill" : "exclamationmark.circle") }.foregroundStyle(d.high ? .primary : .secondary).accessibilityLabel("High priority").accessibilityAddTraits(d.high ? .isSelected : [])
                }
                if d.due.isEmpty { Button { withAnimation { d.due = Day.today; pick = .due } } label: { sign("flag") }.accessibilityLabel("Deadline") }
                Button { let e = d.e; withAnimation { m.drop(); m.delete(e) } } label: { sign("trash") }.accessibilityLabel("Delete the task")
            }.buttonStyle(.plain).labelStyle(Tight()).font(.subheadline).foregroundStyle(.secondary).padding(.leading, 26)
        }
        .onChange(of: d.rows.count) { a, b in if b > a { grew() } }.onChange(of: pick) { _, p in if p != nil { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil); grew() } }
        .padding(.horizontal, 10).padding(.top, 16).padding(.bottom, 8)
        .background { RoundedRectangle(cornerRadius: 14).fill(Color(UIColor { $0.userInterfaceStyle == .dark ? .secondarySystemBackground : .systemBackground })).shadow(color: .black.opacity(0.16), radius: 10, y: 3) }
    }
    struct Tight: LabelStyle { func makeBody(configuration c: Configuration) -> some View { HStack(spacing: 6) { c.icon; c.title }.lineLimit(1).fixedSize() } }
    func sign(_ s: String) -> some View { Image(systemName: s).font(.body).frame(width: 40, height: 40).contentShape(Rectangle()) }
    func days(@ViewBuilder _ l: () -> some View) -> some View {
        Menu {
            Button("Today", systemImage: "star") { set(Day.today) }; Button("Tomorrow", systemImage: "sunrise") { set(Day.text(Date().addingTimeInterval(86400))) }
            Button("Choose a day", systemImage: "calendar") { withAnimation { if d.when.count != 10 { d.when = Day.today }; pick = .day } }; Button("Someday", systemImage: "archivebox") { set("someday") }
            if !d.when.isEmpty { Button("No day", systemImage: "calendar.badge.minus") { set("") } }
        } label: { l().frame(minWidth: 40, minHeight: 40).padding(.horizontal, d.when.isEmpty ? 0 : 8).contentShape(Rectangle()) }.foregroundStyle(d.when.isEmpty ? .secondary : .primary)
    }
    func dues(@ViewBuilder _ l: () -> some View) -> some View {
        Menu { Button("Choose a day", systemImage: "calendar") { withAnimation { pick = .due } }; Button("No deadline", systemImage: "flag.slash") { withAnimation { d.due = ""; pick = nil } } } label: { l().frame(minHeight: 40).padding(.horizontal, 8).contentShape(Rectangle()) }
    }
    func set(_ s: String) { withAnimation { d.when = s; pick = nil } }
    func date(_ s: Binding<String>) -> some View { DatePicker("Day", selection: Binding(get: { Day.date(s.wrappedValue) ?? Date() }, set: { s.wrappedValue = Day.text($0); withAnimation { pick = nil } }), displayedComponents: .date).datePickerStyle(.graphical).labelsHidden().tint(.primary) }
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

struct PhoneView: View {
    @EnvironmentObject var m: Model
    @State private var sure = false
    @State private var pick = false
    var body: some View {
        List {
            Section { LabeledContent("Computer", value: m.near ? "Connected" : "Away"); if let d = m.saved.synced { LabeledContent("Last copy") { Text(d, format: .dateTime.day().month().hour().minute()) } }; LabeledContent("Waiting changes", value: "\(m.saved.queue.count)") } footer: { Text("Without a connection you can still decide, write tasks and change them. The phone keeps your changes and sends them later. Agents, tools and settings stay on the computer.") }
            Section { Toggle("Sync over iCloud", isOn: Binding(get: { m.cloud }, set: { v in if v { pick = true } else { Task { await m.cloudOff() } } })).tint(.gray) } footer: { Text(m.cloud && m.root == nil ? "The phone cannot open iCloud Drive. Turn this off and on again, and choose the folder." : m.strange ? "Your computer does not use the folder \"\(m.folder)\" yet. Check that Foki on your computer is up to date, and that the folder is in its iCloud Drive." : m.cloud ? "Your phone and your computer leave encrypted files in \"\(m.folder)\". Only these two can read them. It starts after the next contact in the same Wi-Fi." : "For the time when you are not in the same Wi-Fi. Turn it on, choose your vault or \"iCloud Drive\", and press \"Open\".") }
            Section { Button("Disconnect this phone", role: .destructive) { sure = true } } footer: { Text("This deletes the copy on the phone\(m.saved.queue.isEmpty ? "" : " and the changes that wait"). Remove the phone also in Foki on your computer: Settings, General.") }
        }.fileImporter(isPresented: $pick, allowedContentTypes: [.folder]) { r in if case .success(let u) = r { Task { await m.choose(u) } } }.confirmationDialog("Disconnect this phone?", isPresented: $sure, titleVisibility: .visible) { Button("Disconnect", role: .destructive) { m.forget() } }
    }
}

struct Main: ButtonStyle { @Environment(\.isEnabled) var on; func makeBody(configuration c: Configuration) -> some View { c.label.fontWeight(.semibold).frame(maxWidth: .infinity).padding(.vertical, 14).foregroundStyle(Color(.systemBackground)).background(Color.primary.opacity(on ? (c.isPressed ? 0.7 : 1) : 0.25), in: Capsule()) } }
struct Quiet: ButtonStyle { func makeBody(configuration c: Configuration) -> some View { c.label.frame(maxWidth: .infinity).padding(.vertical, 14).background(Color(.tertiarySystemFill).opacity(c.isPressed ? 0.6 : 1), in: Capsule()) } }
