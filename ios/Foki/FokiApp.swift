import SwiftUI
import PDFKit
import QuickLook
import ImageIO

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
            PhoneView().tabItem { Label("More", systemImage: "ellipsis") }
        } }
        .alert("Foki", isPresented: Binding(get: { !m.message.isEmpty }, set: { if !$0 { m.message = "" } })) { Button("OK") { m.message = "" } } message: { Text(m.message) }
    }
}

/// One line: is the computer there, and what waits for it. "Undo" shows here after a decision.
struct Status: View {
    @EnvironmentObject var m: Model
    @State private var adding = false
    var body: some View {
        let n = m.saved.queue.count
        HStack {
            if m.open != nil { Text("Changes save when you close the task").lineLimit(1); Spacer(); Button("Done") { withAnimation { m.close() } }.fontWeight(.semibold).foregroundStyle(Color.primary) }
            else if let c = m.last { Text(label(c)).lineLimit(1); Spacer(); Button("Undo") { withAnimation { m.undo() } }.fontWeight(.semibold) }
            else { Text((m.near ? "Connected" : m.root != nil ? "Over iCloud" + (m.saved.synced.map { ", " + ($0.formatted(Calendar.current.isDateInToday($0) ? .dateTime.hour().minute() : .dateTime.day().month().hour().minute())) } ?? "") : "Offline") + (n > 0 && m.last == nil ? " · \(n) \(n == 1 ? "change waits" : "changes wait")" : "")).lineLimit(1); Spacer(); if let v = m.saved.state?.vault.name { Text(v).lineLimit(1) } }
            if m.open == nil { Button { adding = true } label: { Image(systemName: "plus").font(.body.weight(.semibold)).frame(width: 36, height: 28, alignment: .trailing).contentShape(Rectangle()) }.foregroundStyle(Color.primary).accessibilityLabel("New task") }
        }.sheet(isPresented: $adding) { AddView().foregroundStyle(Color.primary).presentationDetents([.medium, .large]) }.font(.footnote).foregroundStyle(m.last == nil ? .secondary : .primary).padding(.horizontal, 16).padding(.vertical, 8).background(Color(.systemBackground))
    }
    func label(_ c: Change) -> String { c.gone == true ? "Deleted." : c.done == true ? "Done." : (c.n ?? 0) > 0 ? "Changed." : c.act == "later" ? "Back: " + Day.name(c.when ?? "") + "." : ["delete": "Deleted.", "approve": "Approved.", "draft": "An agent makes the draft.", "reject": "Rejected.", "change": "An agent works on it.", "next": "An agent does the next step.", "file": "Filed.", "finish": "Done.", "add": "Added.", "edit": "Changed.", "measure": "Saved.", "run": "The run starts."][c.act] ?? "Saved." }
}

struct DecideView: View {
    @EnvironmentObject var m: Model
    @State private var off: CGSize = .zero
    @State private var ask: Ask?
    private enum Way { case up, side, text }
    @State private var way: Way?     // what this movement does. It stays the same until the finger leaves, so a scroll that reaches the end never moves the card
    @State private var end = true    // the text of the card is at its end, so a swipe up moves the card
    @State private var words: [String: String] = [:] // the answer to each question. It stays, so "Undo" or an error brings it back
    @State private var pin = ""     // the card of the answer. It stays in front while the person writes, also if new cards arrive
    @FocusState private var typing: Bool
    struct Ask: Identifiable { var card: Card, act: String; var id: String { card.id + act } }
    var body: some View {
        VStack(spacing: 14) {
            if let x = m.cards.first(where: { typing && $0.id == pin }) ?? m.cards.first {
                ZStack {
                    if let n = m.cards.first(where: { $0.id != x.id }) { CardView(x: n).id(n.id + "-next").scaleEffect(0.96).offset(y: 10).opacity(0.6).allowsHitTesting(false).accessibilityHidden(true) }
                    CardView(x: x, writes: typing) { end = $0 }.id(x.id).offset(off).rotationEffect(.degrees(off.width / 30))
                        .overlay(alignment: off.width > 0 ? .topLeading : .topTrailing) { if abs(off.width) > 30 { Text(off.width > 0 ? yes(x) : no(x)).font(.headline).padding(12).background(.background, in: Capsule()).padding(16) } }
                        .overlay(alignment: .top) { if off.height < -30 { Text("Later").font(.headline).padding(12).background(.background, in: Capsule()).padding(16) } }
                        .accessibilityAction(named: "Later") { later(x) }
                        .simultaneousGesture(DragGesture(minimumDistance: 24).onChanged { g in
                            let t = g.translation; if way == nil { way = abs(t.width) > abs(t.height) ? .side : t.height < 0 && end ? .up : .text }; if way == .text { return }
                            off = way == .up ? CGSize(width: 0, height: min(0, t.height)) : CGSize(width: t.width, height: 0)
                        }.onEnded { g in
                            let was = way; way = nil; if was == .text { return }; if was == .up { if off.height < -110 || off.height < -40 && g.predictedEndTranslation.height < -260 { later(x) } else { withAnimation(.spring) { off = .zero } }; return }
                            let w = off.width; if w > 110 { go(x, true) } else if w < -110 { go(x, false) } else { withAnimation(.spring) { off = .zero } } })
                }
                if !typing { HStack { if !x.asks.isEmpty { Button("Reject") { go(x, false) }.modifier(Small()); if x.state == "open" { Button(x.you ? "Agent" : "Change") { ask = Ask(card: x, act: "change") }.modifier(Small()) } }; if x.sends { Text(x.mail == true ? "The draft goes to nobody. You send it in Gmail." : "This card sends a message. Approve it on your computer.").font(.footnote).foregroundStyle(.secondary) }; Spacer(); Button("Later") { later(x) }.modifier(Small()) } }
                if !x.asks.isEmpty { AnswerBar(text: Binding(get: { words[x.id + x.asks] ?? "" }, set: { words[x.id + x.asks] = $0 }), typing: $typing) { go(x, true) }.id(x.id + "-answer").onChange(of: typing) { _, on in if on { pin = x.id } } } else { HStack(spacing: 10) {
                    Button(no(x)) { go(x, false) }.buttonStyle(Quiet())
                    if x.state != "finished" { Button(x.you && x.state == "open" ? "Agent" : "Change") { ask = Ask(card: x, act: "change") }.buttonStyle(Quiet()) }
                    if x.state == "finished", x.type != "Suggest" { Button("Next step") { ask = Ask(card: x, act: "next") }.buttonStyle(Quiet()) }
                    Button(yes(x)) { go(x, true) }.buttonStyle(Main()).disabled(x.sends && x.mail != true)
                } }
            } else { Spacer(); Text("Nothing to decide").font(.title2.bold()); Text(m.near ? "New cards show here." : "The phone gets new cards when your computer is near.").foregroundStyle(.secondary).multilineTextAlignment(.center); Spacer() }
        }.padding(.horizontal, 16).padding(.bottom, 12).background(Color(.systemGroupedBackground))
        .sheet(item: $ask) { a in NoteView(title: a.act == "next" ? "What comes next?" : a.act == "reject" ? "Why not?" : a.card.state == "finished" ? "What is wrong?" : "What must change?", need: a.act != "reject", hint: a.act == "next" ? "For example: Send this to Dana by email" : "Write it here", ok: a.act == "next" ? "Let an agent do it" : "Send") { t in m.decide(a.card, a.act, note: t) }.presentationDetents([.medium, .large]) }
    }
    func said(_ x: Card) -> String { (words[x.id + x.asks] ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    func yes(_ x: Card) -> String { !x.asks.isEmpty ? (said(x).isEmpty ? "Answer" : "Send") : x.state == "finished" ? "Got it" : x.state == "stuck" ? "I did it" : x.you ? "Done" : x.mail == true ? "Draft" : "Approve" }
    func no(_ x: Card) -> String { x.state == "finished" ? "Wrong" : "Reject" }
    func later(_ x: Card) { withAnimation(.easeOut(duration: 0.2)) { off = CGSize(width: 0, height: -900) } completion: { m.later(x); off = .zero } }
    func go(_ x: Card, _ right: Bool) {
        let back = { withAnimation(.spring) { off = .zero } }
        if right, x.sends, x.mail != true { return back() }
        if right, !x.asks.isEmpty, said(x).isEmpty { back(); typing = true; return }
        if !right, x.state == "finished" { back(); ask = Ask(card: x, act: "change"); return }
        typing = false; let t = said(x)
        withAnimation(.easeOut(duration: 0.2)) { off = CGSize(width: right ? 700 : -700, height: 0) } completion: { if right, !x.asks.isEmpty { m.decide(x, x.reply, note: t); off = .zero; return }; m.decide(x, right ? (x.state == "finished" ? "file" : x.mail == true ? "draft" : "approve") : "reject"); off = .zero }
    }
}

/// A file of a card: a picture of its first page, its name and its size. A press opens all pages, with "Share".
struct PaperView: View {
    @EnvironmentObject var m: Model
    let p: Paper
    var load = true
    @State private var url: URL?
    @State private var open: URL?
    @State private var pic: UIImage?
    @State private var pages = 0
    @State private var busy = false
    @State private var away = false
    private var shows: Bool { ["pdf", "png", "jpg", "jpeg", "gif", "webp", "heic"].contains(p.ext) }
    var body: some View {
        Button { Task { if url == nil { await get() }; open = url } } label: {
            VStack(alignment: .leading, spacing: 0) {
                if let pic { Image(uiImage: pic).resizable().scaledToFit().frame(maxWidth: .infinity, maxHeight: 220).padding(12).background(Color(.systemGray5)).accessibilityHidden(true) }
                HStack(spacing: 12) {
                    Image(systemName: shows && p.ext != "pdf" ? "photo" : "doc.text").foregroundStyle(.secondary)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(p.name).font(.subheadline.weight(.semibold)).lineLimit(2).multilineTextAlignment(.leading)
                        Text(away ? "The phone does not reach this file. Press to try again." : [p.ext.uppercased(), pages > 0 ? "\(pages) \(pages == 1 ? "page" : "pages")" : "", ByteCountFormatter.string(fromByteCount: Int64(p.size), countStyle: .file)].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0); if busy { ProgressView() } else { Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary) }
                }.padding(12)
            }.background(Color(.tertiarySystemFill)).clipShape(RoundedRectangle(cornerRadius: 12)).contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(busy).accessibilityHint("Opens the file").quickLookPreview($open).task(id: p.v + (m.near ? "1" : "0")) { if load, shows, url == nil { await get() } }
    }
    private func get() async {
        guard !busy else { return }; busy = true; defer { busy = false }; url = await m.file(p); away = url == nil; guard let u = url, shows else { return }; let pdf = p.ext == "pdf"
        let r: (UIImage?, Int) = await Task.detached {
            if pdf { guard let d = PDFDocument(url: u), let a = d.page(at: 0) else { return (nil, 0) }; let s = a.bounds(for: .cropBox).size, k = 900 / max(s.width, s.height, 1); return (a.thumbnail(of: CGSize(width: s.width * k, height: s.height * k), for: .cropBox), d.pageCount) }
            guard let s = CGImageSourceCreateWithURL(u as CFURL, nil), let i = CGImageSourceCreateThumbnailAtIndex(s, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 1200] as CFDictionary) else { return (nil, 0) }; return (UIImage(cgImage: i), 0)
        }.value
        pic = r.0; pages = r.1
    }
}

struct CardView: View {
    let x: Card
    var writes = false      // the person writes the answer: the end of the question stays above the keyboard
    var end: (Bool) -> Void = { _ in }
    @State private var tall: CGFloat = 0
    @State private var low: CGFloat = 0
    var body: some View {
        ScrollViewReader { way in ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let t = x.trail { (Text(Image(systemName: x.state == "finished" ? "checkmark" : x.state == "stuck" ? "exclamationmark.circle" : "arrow.uturn.left")) + Text("  " + t.k + "  ").fontWeight(.semibold) + Text(t.v).foregroundStyle(.secondary)).font(.subheadline).lineLimit(3).frame(maxWidth: .infinity, alignment: .leading).padding(12).background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12)) }
                Text([x.trail != nil ? x.type : x.state == "finished" ? "Finished" : !(x.question ?? "").isEmpty ? "Question" : x.state == "stuck" ? "Needs your step" : x.type, x.due.isEmpty ? "" : "due " + x.due, x.private ? "private" : ""].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(!x.due.isEmpty && x.due < Day.today ? Color.red : .secondary)
                Text(x.title).font(.title2.bold()).fixedSize(horizontal: false, vertical: true)
                if !x.sub.isEmpty { Text(x.sub).foregroundStyle(.secondary) }
                if let f = x.from { DisclosureGroup { Text(f.v.isEmpty ? "This is done." : f.v).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6) } label: { VStack(alignment: .leading, spacing: 2) { Text("Follows from").font(.footnote).foregroundStyle(.secondary); Text(f.k).font(.subheadline).multilineTextAlignment(.leading) } } }
                if let q = x.question, !q.isEmpty { Prose(q).id("question") } else if !x.result.isEmpty { Prose(x.result) }
                let papers = (x.files ?? []).filter(\.good), own = papers.filter { $0.mine == true }; ForEach(papers.filter { $0.mine != true }) { PaperView(p: $0) }
                if !own.isEmpty { VStack(alignment: .leading, spacing: 8) { Text("You added").font(.footnote).foregroundStyle(.secondary); ForEach(own) { PaperView(p: $0, load: x.state == "open") } } }
                ForEach(x.facts, id: \.self) { f in HStack(alignment: .top) { Text(f.k).foregroundStyle(.secondary); Spacer(); Text(f.v).multilineTextAlignment(.trailing) }.font(.subheadline) }
                if x.state == "open" { part("Question", x.asks).id("question") }; part("What happens", x.after == x.title ? "" : x.after); part("Why", x.why); part("Text", x.draft)
                if let u = URL(string: x.link), !x.link.isEmpty { Link("Open " + (u.host ?? "link"), destination: u).underline() }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(22)
                .background(GeometryReader { g in Color.clear.onAppear { low = g.frame(in: .named("card")).maxY }.onChange(of: g.frame(in: .named("card")).maxY) { _, v in low = v } })
        }.onChange(of: writes) { _, on in if on { DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { withAnimation { way.scrollTo("question", anchor: .bottom) } } } }
        .coordinateSpace(.named("card")).background(GeometryReader { g in Color.clear.onAppear { tall = g.size.height }.onChange(of: g.size.height) { _, v in tall = v } })
        .onChange(of: low <= tall + 4, initial: true) { _, v in end(v) }.scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively).background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22)).clipShape(RoundedRectangle(cornerRadius: 22)).shadow(color: .black.opacity(0.07), radius: 14, y: 5) }
    }
    @ViewBuilder func part(_ t: String, _ s: String) -> some View { if !s.isEmpty, x.state != "finished" { VStack(alignment: .leading, spacing: 4) { Text(t).font(.footnote).foregroundStyle(.secondary); Group { if t == "Text" { Text(s) } else { Prose(s) } }.contextMenu { Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = s } } } } }
}

/// The field for an answer, directly below the question. The card stays readable above the keyboard.
struct AnswerBar: View {
    @Binding var text: String
    var typing: FocusState<Bool>.Binding
    let send: () -> Void
    var body: some View {
        let none = text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        HStack(alignment: .bottom, spacing: 8) {
            TextField("Write your answer", text: $text, axis: .vertical).lineLimit(1...6).focused(typing).padding(.vertical, 14)
            Button(action: send) { Image(systemName: "arrow.up").font(.body.weight(.semibold)).foregroundStyle(Color(.systemBackground)).frame(width: 38, height: 38).background(Color.primary.opacity(none ? 0.25 : 1), in: Circle()) }.buttonStyle(.plain).disabled(none).padding(.bottom, 6).accessibilityLabel("Send the answer")
        }.padding(.leading, 20).padding(.trailing, 6).background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 25)).contentShape(RoundedRectangle(cornerRadius: 25)).onTapGesture { typing.wrappedValue = true }
    }
}
struct Small: ViewModifier { func body(content: Content) -> some View { content.buttonStyle(.plain).font(.subheadline).foregroundStyle(.secondary).padding(.horizontal, 6).frame(minHeight: 36).contentShape(Rectangle()) } }
/// Bold text, code and links of an agent. The lines stay as they are.
func rich(_ s: String) -> AttributedString { (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s) }

/// The text of an agent: paragraphs, and lists with one point for each line. The computer cuts long paragraphs into points (airy).
struct Prose: View {
    let lines: [String]
    init(_ s: String) { lines = s.components(separatedBy: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) { ForEach(Array(lines.enumerated()), id: \.offset) { _, l in
            if let r = l.range(of: "^([-*•]|\\d+[.)])\\s+", options: .regularExpression) {
                let m = l[r].trimmingCharacters(in: .whitespaces)
                HStack(alignment: .firstTextBaseline, spacing: 9) { Text(m.first?.isNumber == true ? m : "•").foregroundStyle(.secondary).accessibilityHidden(m.first?.isNumber != true); Text(rich(String(l[r.upperBound...]))) }
            } else if let r = l.range(of: "^#{1,4}\\s+", options: .regularExpression) { Text(rich(String(l[r.upperBound...]))).fontWeight(.semibold) } else { Text(rich(l)) }
        } }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct NoteView: View {
    let title: String, need: Bool; var hint = "Write it here", ok = "Send"; let done: (String) -> Void
    @State private var text = ""
    @FocusState private var on: Bool
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(title).font(.title3.bold()); TextField(hint, text: $text, axis: .vertical).lineLimit(3...10).focused($on)
            Spacer(); HStack { Button("Cancel") { dismiss() }.buttonStyle(Quiet()); Button(ok) { dismiss(); done(text.trimmingCharacters(in: .whitespacesAndNewlines)) }.buttonStyle(Main()).disabled(need && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
        }.padding(22).onAppear { on = true }
    }
}

/// The tasks of the person in parts: high priority, today, later. A press on the circle finishes a task, and a press on the text opens it in its place. A press beside it closes it.
struct ListView: View {
    @EnvironmentObject var m: Model
    @State private var text = ""
    @State private var memo = ""
    @State private var agent = false
    @FocusState private var inMemo: Bool
    @FocusState private var on: Bool
    @State private var box: CGRect = .zero         // the size of the open task
    @State private var wide: Set<String> = []      // these tasks show their subtasks
    @State private var someday = false
    @StateObject private var hand = Hand()
    var body: some View {
        let parts = m.saved.parts(), agents = m.saved.added.filter { $0.who == "agent" }
        let lines = Line.all(parts, someday: someday)
        let open = m.open.flatMap { id in parts.contains { p in (p.id != .someday || someday) && p.list.contains { $0.id == id } } ? id : nil }
        NavigationStack { ScrollViewReader { s in
            List {
                Text("To do").font(.largeTitle.bold()).frame(maxWidth: .infinity, alignment: .leading).modifier(Rest(off: open != nil, tap: close)).listRowSeparator(.hidden).accessibilityAddTraits(.isHeader)
                ForEach(lines) { l in switch l {
                    case .head(let p): head(p).padding(.top, 4).modifier(Rest(off: open != nil, tap: close)).modifier(Spot(hand: hand, id: l.id, on: false, start: {}, drop: { _ in })).listRowSeparator(.hidden)
                    case .task(let e, let k):
                        if e.id == open { card(e, { show(s, e.id, .bottom) }, { show(s, e.id, nil) }) } else { Group { line(e, k); if wide.contains(e.id) { steps(e) } }.modifier(Rest(off: open != nil, tap: close)).modifier(Spot(hand: hand, id: e.id, on: open == nil && m.sorts && !wide.contains(e.id), start: { on = false; inMemo = false }) { place(e.id, $0, lines) }) }
                } }
                if !agents.isEmpty { Section { ForEach(agents) { c in HStack(alignment: .firstTextBaseline, spacing: 12) { Image(systemName: "arrow.up.circle").font(.title3); VStack(alignment: .leading, spacing: 2) { Text(c.title); Text("Starts when your computer has it").font(.footnote).foregroundStyle(.secondary) } }.swipeActions { Button("Delete", role: .destructive) { withAnimation { m.change(c) { $0.gone = true } } } } } } header: { Text("For an agent").font(.title3.bold()).foregroundStyle(Color.primary).textCase(nil) }.listSectionSeparator(.hidden) }
                if parts.isEmpty, agents.isEmpty { Text("Nothing is open. Write what you need in the field below.").foregroundStyle(.secondary).listRowSeparator(.hidden) }
                if open != nil { Color.clear.frame(height: 420).modifier(Rest(off: true, tap: close)).listRowSeparator(.hidden) }
            }.listStyle(.plain).listSectionSpacing(0).environment(\.defaultMinListRowHeight, 36).scrollDismissesKeyboard(.immediately).simultaneousGesture(TapGesture().onEnded { on = false; inMemo = false }, including: open == nil ? .all : .subviews)   // it would block the calendar of the open task
           .toolbar(.hidden, for: .navigationBar).modifier(Clear())
            .safeAreaInset(edge: .bottom, spacing: 0) { if open == nil { field.opacity(hand.id == nil ? 1 : 0).allowsHitTesting(hand.id == nil).overlay { if hand.id != nil { Targets(hand: hand).transition(.opacity) } }.animation(.easeOut(duration: 0.15), value: hand.id) } }
            .overlay { if let id = hand.id, let e = parts.flatMap(\.list).first(where: { $0.id == id }) { Ghost(finger: hand.point, title: e.job.title) } }
            .onChange(of: open) { _, id in if let id { show(s, id, nil) } }
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in if let open, box.height < 380 { show(s, open, nil) } }   // a longer card does not fit above the keyboard
        } }.onDisappear { m.close() }
    }
    /// The finger left the task here.
    func place(_ id: String, _ mark: String, _ lines: [Line]) {
        if let t = Targets.all.first(where: { Hand.named + $0.name == mark }) { return withAnimation { m.put(id, t.part, t.part == .later ? Day.text(Date().addingTimeInterval(86400)) : "") } }
        let after = mark.hasSuffix(" after"), line = String(mark.dropLast(after ? 6 : 7))
        if let from = lines.firstIndex(where: { $0.id == id }), let to = lines.firstIndex(where: { $0.id == line }) { withAnimation { m.drop(lines, from, after ? to + 1 : to) } }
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
        let s = [x.high == true && k != .high ? "High priority" : "", k == .later ? Day.name(x.when) : k == .high && x.eve == true && x.when == Day.today ? "This evening" : k == .high && x.when == Day.today ? "Today" : "", k == .someday ? "" : x.time, x.due.isEmpty ? "" : late ? "Deadline was " + Day.name(x.due) : "Deadline " + Day.name(x.due), x.repeats ? "Repeats" : "", x.memo.isEmpty ? "" : "Note", (m.goals.first { $0.id == x.goal }?.name).map { "Goal: " + $0 } ?? "", e.new == nil ? "" : "Not sent yet"].filter { !$0.isEmpty }.joined(separator: " · ")
        return HStack(alignment: .firstTextBaseline, spacing: 12) {
            Button { withAnimation { m.finish(e) } } label: { Image(systemName: x.repeats ? "repeat.circle" : "circle").font(.title3) }.buttonStyle(.plain).disabled(x.repeats).accessibilityLabel("Done: " + x.title)
            VStack(alignment: .leading, spacing: 2) { Text(x.title); if !s.isEmpty { Text(s).font(.footnote).foregroundStyle(late ? Color.red : .secondary) } }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle()).onTapGesture { if !on, !inMemo { withAnimation { m.show(e) } } }.accessibilityAddTraits(.isButton)
            if !c.isEmpty { Button { withAnimation { if wide.remove(e.id) == nil { wide.insert(e.id) } } } label: { HStack(spacing: 4) { Text("\(c.filter(\.on).count)/\(c.count)").monospacedDigit(); Image(systemName: "chevron.right").rotationEffect(.degrees(wide.contains(e.id) ? 90 : 0)) }.font(.footnote).foregroundStyle(.secondary).padding(.vertical, 6).padding(.leading, 8).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("\(c.filter(\.on).count) of \(c.count) subtasks are done. " + (wide.contains(e.id) ? "Hide them" : "Show them")) }
        }
        .swipeActions(edge: .trailing) { Button("Delete", role: .destructive) { withAnimation { m.delete(e) } } }
        .swipeActions(edge: .leading) { if m.rich { Button(x.high == true ? "Normal" : "High priority") { withAnimation { m.set(e) { $0.high = x.high != true } } }.tint(.gray) } }
        .accessibilityActions {   // a long press drags the task
            Button("Today", systemImage: "sun.max") { plan(e, Day.today) }; Button("Tomorrow", systemImage: "sunrise") { plan(e, Day.text(Date().addingTimeInterval(86400))) }; Button("Someday", systemImage: "archivebox") { plan(e, "someday") }
            if !x.when.isEmpty { Button("No day", systemImage: "calendar.badge.minus") { plan(e, "") } }
            if m.rich { Button(x.high == true ? "Normal priority" : "High priority", systemImage: "exclamationmark") { withAnimation { m.set(e) { $0.high = x.high != true } } } }
            Button("Delete", systemImage: "trash", role: .destructive) { withAnimation { m.delete(e) } }
        }
    }
    func steps(_ e: Entry) -> some View {
        ForEach(Array((e.job.check ?? []).enumerated()), id: \.offset) { i, c in
            Button { withAnimation { m.set(e) { $0.check?[i].on.toggle() } } } label: { HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: c.on ? "checkmark.circle.fill" : "circle"); Text(c.t).strikethrough(c.on).frame(maxWidth: .infinity, alignment: .leading) }.font(.subheadline).foregroundStyle(c.on ? .secondary : .primary).contentShape(Rectangle()) }.buttonStyle(.plain).padding(.leading, 34).listRowSeparator(.hidden).accessibilityLabel(c.t).accessibilityValue(c.on ? "Done" : "Open")
        }
    }
    func plan(_ e: Entry, _ day: String) { withAnimation { m.set(e) { if $0.when != day { $0.when = day; $0.eve = false } } } }
    var field: some View {
        HStack(alignment: .bottom, spacing: 10) {
            VStack(alignment: .leading, spacing: 6) {
                TextField("Write what you need", text: $text, axis: .vertical).lineLimit(1...4).focused($on)
                if on || inMemo || !memo.isEmpty { TextField("Notes", text: $memo, axis: .vertical).lineLimit(1...5).font(.subheadline).focused($inMemo) }
            }.padding(.vertical, 6)
            Group { if on || inMemo { Button { on = false; inMemo = false } label: { Image(systemName: "keyboard.chevron.compact.down") }.foregroundStyle(.secondary).accessibilityLabel("Close the keyboard") }
            Button(agent ? "Agent" : "Me") { agent.toggle() }.font(.subheadline).foregroundStyle(.secondary).accessibilityLabel("Who does it: " + (agent ? "an agent" : "me"))
            Button { let n = memo.trimmingCharacters(in: .whitespacesAndNewlines), t = text.trimmingCharacters(in: .whitespacesAndNewlines) + (n.isEmpty ? "" : "\n" + n); text = ""; memo = ""; on = false; inMemo = false; withAnimation { m.write(t, agent: agent) } } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }.disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty).accessibilityLabel("Add") }.frame(minHeight: 34)
        }.padding(.leading, 18).padding(.trailing, 8).padding(.vertical, 8).background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 24)).padding(12).background(Color(.systemBackground))
    }
}

/// The task that the finger drags. iOS has a drag of its own, but in a list it gives either a new place in the list or a drop beside it, never both.
@MainActor final class Hand: ObservableObject {
    @Published var id: String?
    @Published var mark = ""                       // where it goes: "<id of a line> before", "<id of a line> after" or the name of a target
    var frames: [String: CGRect] = [:], point = Finger()
    final class Finger: ObservableObject { @Published var at = CGPoint.zero }
    static let named = "target "

    func begin(_ id: String, _ p: CGPoint) { UIImpactFeedbackGenerator(style: .medium).impactOccurred(); point.at = p; mark = ""; self.id = id }
    func move(_ p: CGPoint) {
        point.at = p; var m = ""
        if let t = frames.first(where: { $0.key.hasPrefix(Self.named) && $0.value.contains(p) }) { m = t.key }
        else if let r = frames.first(where: { !$0.key.hasPrefix(Self.named) && $0.value.insetBy(dx: -40, dy: 0).contains(p) }), r.key != id { m = r.key + (r.key.hasPrefix("#") || p.y > r.value.midY ? " after" : " before") }
        if m != mark { mark = m; if !m.isEmpty { UISelectionFeedbackGenerator().selectionChanged() } }
    }
    func end() { id = nil; mark = "" }
}
/// Hold a task to drag it. A fast move still scrolls the list.
@available(iOS 18.0, *) struct Hold: UIGestureRecognizerRepresentable {
    let hand: Hand, id: String, start: () -> Void, drop: (String) -> Void
    final class Coordinator { var roll: Timer? }
    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }
    func makeUIGestureRecognizer(context: Context) -> UILongPressGestureRecognizer { let g = UILongPressGestureRecognizer(); g.minimumPressDuration = 0.35; return g }
    func handleUIGestureRecognizerAction(_ g: UILongPressGestureRecognizer, context: Context) {
        let p = context.converter.location(in: .global), c = context.coordinator
        switch g.state {
        case .began: start(); hand.begin(id, p); c.roll?.invalidate(); c.roll = Timer.scheduledTimer(withTimeInterval: 1 / 60, repeats: true) { _ in MainActor.assumeIsolated { scroll(g) } }
        case .changed: hand.move(p)
        case .ended: c.roll?.invalidate(); hand.move(p); let m = hand.mark; hand.end(); if !m.isEmpty { drop(m) }
        case .cancelled, .failed: c.roll?.invalidate(); hand.end()
        default: break
        }
    }
    /// Near the top or the bottom of the list, the list moves.
    @MainActor func scroll(_ g: UIGestureRecognizer) {
        var v = g.view; while v != nil, !(v is UIScrollView) { v = v?.superview }; guard hand.id != nil, !hand.mark.hasPrefix(Hand.named), let l = v as? UIScrollView else { return }
        let y = g.location(in: nil).y, f = l.convert(l.bounds, to: nil), top = f.minY + 50, low = f.maxY - l.adjustedContentInset.bottom - 30, d = y < top ? y - top : y > low ? y - low : 0; guard d != 0 else { return }
        let from = -l.adjustedContentInset.top, to = max(from, l.contentSize.height + l.adjustedContentInset.bottom - l.bounds.height), n = min(max(l.contentOffset.y + max(-8, min(8, d / 6)), from), to)
        if n != l.contentOffset.y { l.contentOffset.y = n; hand.move(g.location(in: nil)) }
    }
}
/// A line of the list: it can be the place for a task, and a task can start there.
struct Spot: ViewModifier {
    @ObservedObject var hand: Hand
    let id: String, on: Bool, start: () -> Void, drop: (String) -> Void
    func body(content: Content) -> some View {
        let c = content.padding(.vertical, 11).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle()).opacity(hand.id == id ? 0.3 : 1)
            .overlay(alignment: hand.mark == id + " before" ? .top : .bottom) { if hand.mark == id + " before" || hand.mark == id + " after" { Capsule().frame(height: 2).foregroundStyle(Color.primary) } }
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { hand.frames[id] = $0 }.onDisappear { hand.frames[id] = nil }
            .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
        if on, #available(iOS 18.0, *) { c.gesture(Hold(hand: hand, id: id, start: start, drop: drop)) } else { c }
    }
}
/// The task under the finger
struct Ghost: View {
    @ObservedObject var finger: Hand.Finger
    let title: String
    var body: some View { GeometryReader { g in
        Text(title).lineLimit(1).padding(.horizontal, 16).padding(.vertical, 12).frame(maxWidth: 300).fixedSize(horizontal: false, vertical: true).background(Color(.tertiarySystemBackground), in: RoundedRectangle(cornerRadius: 14)).shadow(color: .black.opacity(0.25), radius: 12, y: 4)
            .position(x: min(max(finger.at.x - g.frame(in: .global).minX, 130), g.size.width - 130), y: finger.at.y - g.frame(in: .global).minY - 44)
    }.ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true) }
}
/// The parts of the list as targets, also the empty ones. They show in place of the field while the person drags a task.
struct Targets: View {
    @ObservedObject var hand: Hand
    static let all: [(name: String, icon: String, part: Part.Kind)] = [("High", "exclamationmark", .high), ("Today", "sun.max", .today), ("Evening", "moon", .evening), ("Tomorrow", "sunrise", .later), ("Any time", "tray", .any), ("Someday", "archivebox", .someday)]
    var body: some View {
        HStack(spacing: 2) { ForEach(Self.all, id: \.name) { t in
            let k = Hand.named + t.name, over = hand.mark == k
            VStack(spacing: 4) { Image(systemName: t.icon).font(.body).frame(height: 20); Text(t.name).font(.caption2).lineLimit(1).minimumScaleFactor(0.8) }.foregroundStyle(over ? Color(.systemBackground) : .primary).frame(maxWidth: .infinity).padding(.vertical, 9)
                .background(over ? Color.primary : .clear, in: RoundedRectangle(cornerRadius: 20)).onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { hand.frames[k] = $0 }.onDisappear { hand.frames[k] = nil }
        } }.padding(4).background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 24)).padding(.horizontal, 8).accessibilityHidden(true)
    }
}
/// iOS blurs the top of a list. These pages have a line above the list, so the blur would cover their title.
struct Clear: ViewModifier { func body(content: Content) -> some View { if #available(iOS 26.0, *) { content.scrollEdgeEffectHidden(true, for: .top) } else { content } } }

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
            if x.goal != nil, let g = m.goals.first(where: { $0.id == d.goal }) { GoalMenu(goal: $box.d.goal) { Label(g.name, systemImage: "scope").lineLimit(1) }.font(.subheadline).foregroundStyle(.primary).padding(.leading, 34) }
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
                if x.goal != nil, !m.goals.isEmpty, d.goal.isEmpty { GoalMenu(goal: $box.d.goal) { sign("scope") }.accessibilityLabel("Goal") }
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

/// Links a task to a key result.
struct GoalMenu<L: View>: View {
    @EnvironmentObject var m: Model
    @Binding var goal: String
    @ViewBuilder let label: () -> L
    var body: some View { Menu { Picker("Goal", selection: $goal) { Text("No goal").tag(""); ForEach(m.goals) { Text($0.name).tag($0.id) } } } label: { label() } }
}

/// A new task from each page, with its note, day, deadline and goal from the start.
struct AddView: View {
    @EnvironmentObject var m: Model
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var memo = ""
    @State private var agent = false
    @State private var when = ""
    @State private var due = ""
    @State private var goal = ""
    @FocusState private var on: Bool
    var ready: Bool { !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            TextField("New task", text: $title, axis: .vertical).font(.title3.bold()).lineLimit(1...3).focused($on)
            TextField("Notes", text: $memo, axis: .vertical).lineLimit(2...8)
            ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) {
                if !agent {
                    Menu { Button("Today") { when = Day.today }; Button("Tomorrow") { when = Day.text(Date().addingTimeInterval(86400)) }; Button("In 1 week") { when = Day.text(Date().addingTimeInterval(7 * 86400)) }; Button("Someday") { when = "someday" }; if !when.isEmpty { Button("No day") { when = "" } } } label: { chip(when.isEmpty ? "Day" : when == "someday" ? "Someday" : Day.name(when), "calendar", !when.isEmpty) }
                }
                Menu { Button("Today") { due = Day.today }; Button("Tomorrow") { due = Day.text(Date().addingTimeInterval(86400)) }; Button("In 1 week") { due = Day.text(Date().addingTimeInterval(7 * 86400)) }; if !due.isEmpty { Button("No deadline") { due = "" } } } label: { chip(due.isEmpty ? "Deadline" : Day.name(due), "flag", !due.isEmpty) }
                if !m.goals.isEmpty { GoalMenu(goal: $goal) { chip(m.goals.first { $0.id == goal }?.name ?? "Goal", "scope", !goal.isEmpty) } }
            } }
            Spacer(minLength: 0)
            Picker("Who does it?", selection: $agent) { Text("I do it").tag(false); Text("An agent does it").tag(true) }.pickerStyle(.segmented)
            HStack { Button("Cancel") { dismiss() }.buttonStyle(Quiet()); Button("Add") { let n = memo.trimmingCharacters(in: .whitespacesAndNewlines), t = title.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespacesAndNewlines); dismiss(); withAnimation { m.write(t + (n.isEmpty ? "" : "\n" + n), agent: agent, goal: goal.isEmpty ? nil : goal, when: agent || when.isEmpty ? nil : when, due: due.isEmpty ? nil : due) } }.buttonStyle(Main()).disabled(!ready) }
        }.padding(22).onAppear { on = true }.interactiveDismissDisabled(ready || !memo.isEmpty)
    }
    func chip(_ t: String, _ s: String, _ set: Bool) -> some View { Label(t, systemImage: s).font(.subheadline).lineLimit(1).frame(maxWidth: 220).fixedSize().padding(.horizontal, 12).padding(.vertical, 8).background(Color(.tertiarySystemFill), in: Capsule()).foregroundStyle(set ? .primary : .secondary) }
}

/// The main numbers of each part. A press shows where a number comes from.
struct NumbersView: View {
    @EnvironmentObject var m: Model
    @State private var open: String?
    var body: some View {
        let all = m.saved.state?.numbers ?? [], clients = m.saved.state?.clients ?? [], deals = m.saved.state?.deals ?? []
        NavigationStack { List {
            if !clients.isEmpty { NavigationLink { ClientsView() } label: { HStack { Text("Clients").fontWeight(.semibold); Spacer(); Text("\(clients.filter { $0.state != "ended" }.count)").foregroundStyle(.secondary) } } }
            if !deals.isEmpty { NavigationLink { DealsView() } label: { HStack { Text("Deals").fontWeight(.semibold); Spacer(); Text("\(deals.count)").foregroundStyle(.secondary) } } }
            ForEach(all) { g in Section(g.title) { ForEach(g.rows, id: \.self) { r in
                let id = g.id + "|" + r.k
                Button { withAnimation { open = open == id ? nil : id } } label: { VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline) { Text(r.k).foregroundStyle(.secondary); Spacer(minLength: 16); Text(r.v).fontWeight(.semibold).monospacedDigit().multilineTextAlignment(.trailing) }
                    if open == id { Text([r.s, r.at.isEmpty ? "" : "Value of " + r.at].filter { !$0.isEmpty }.joined(separator: "\n")).font(.footnote).foregroundStyle(.secondary) }
                }.contentShape(Rectangle()) }.buttonStyle(.plain)
            } } }
            if all.isEmpty { Text("The numbers come with the next contact to your computer.").foregroundStyle(.secondary) }
        }.listStyle(.plain).toolbar(.hidden, for: .navigationBar).modifier(Clear()) }
    }
}

struct PhoneView: View {
    @EnvironmentObject var m: Model
    @State private var sure = false
    @State private var pick = false
    var body: some View {
        List {
            if let runs = m.saved.state?.runs, !runs.isEmpty { Section { ForEach(runs) { r in RunRow(r: r) } } header: { Text("Runs") } footer: { Text("The run works on your computer. If your computer is away for more than an hour, it does not start.") } }
            Section {
                Toggle("Open tasks each day", isOn: Binding(get: { m.daily >= 0 }, set: { m.daily = $0 ? 480 : -1 })).tint(.gray)
                if m.daily >= 0 { DatePicker("Time", selection: Binding(get: { Calendar.current.date(bySettingHour: m.daily / 60, minute: m.daily % 60, second: 0, of: Date()) ?? Date() }, set: { let c = Calendar.current.dateComponents([.hour, .minute], from: $0); m.daily = (c.hour ?? 8) * 60 + (c.minute ?? 0) }), displayedComponents: .hourAndMinute) }
                if m.blocked { Button("iOS blocks the notifications. Open the settings") { if let u = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(u) } } }
            } header: { Text("Notifications") } footer: { Text("One notification with the tasks for the day. A task with a time also has its own one. The titles show on the lock screen, except for private tasks.") }
            Section { LabeledContent("Computer", value: m.near ? "Connected" : "Away"); if let d = m.saved.synced { LabeledContent("Last copy") { Text(d, format: .dateTime.day().month().hour().minute()) } }; LabeledContent("Waiting changes", value: "\(m.saved.queue.count)") } footer: { Text("Without a connection you can still decide, write tasks and change them. The phone keeps your changes and sends them later. Tools and settings stay on the computer.") }
            Section { Toggle("Sync over iCloud", isOn: Binding(get: { m.cloud }, set: { v in if v { pick = true } else { Task { await m.cloudOff() } } })).tint(.gray) } footer: { Text(m.cloud && m.root == nil ? "The phone cannot open iCloud Drive. Turn this off and on again, and choose the folder." : m.strange ? "Your computer does not use the folder \"\(m.folder)\" yet. Check that Foki on your computer is up to date, and that the folder is in its iCloud Drive." : m.cloud ? "Your phone and your computer leave encrypted files in \"\(m.folder)\". Only these two can read them. It starts after the next contact in the same Wi-Fi." : "For the time when you are not in the same Wi-Fi. Turn it on, choose your vault or \"iCloud Drive\", and press \"Open\".") }
            Section { Button("Disconnect this phone", role: .destructive) { sure = true } } footer: { Text("This deletes the copy on the phone\(m.saved.queue.isEmpty ? "" : " and the changes that wait"). Remove the phone also in Foki on your computer: Settings, General.") }
        }.fileImporter(isPresented: $pick, allowedContentTypes: [.folder]) { r in if case .success(let u) = r { Task { await m.choose(u) } } }.confirmationDialog("Disconnect this phone?", isPresented: $sure, titleVisibility: .visible) { Button("Disconnect", role: .destructive) { m.forget() } }
    }
}

struct RunRow: View {
    @EnvironmentObject var m: Model
    let r: Run
    var body: some View {
        let on = r.state == "running", waits = m.waits(r)
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 2) { Text(r.name); Text(on ? "Works now" : waits ? "Starts when your computer has it" : r.state == "failed" ? "The last run did not finish" : (Saved.time(r.last).map { "Last run " + $0.formatted(.dateTime.day().month().hour().minute()) } ?? "No run yet")).font(.footnote).foregroundStyle(r.state == "failed" && !on && !waits ? Color.red : .secondary) }
            Spacer(); if on { ProgressView() } else { Button("Start") { withAnimation { m.run(r) } }.buttonStyle(.bordered).buttonBorderShape(.capsule).disabled(waits).accessibilityLabel("Start " + r.name) }
        }
    }
}

struct Main: ButtonStyle { @Environment(\.isEnabled) var on; func makeBody(configuration c: Configuration) -> some View { c.label.fontWeight(.semibold).frame(maxWidth: .infinity).padding(.vertical, 14).foregroundStyle(Color(.systemBackground)).background(Color.primary.opacity(on ? (c.isPressed ? 0.7 : 1) : 0.25), in: Capsule()) } }
struct Quiet: ButtonStyle { func makeBody(configuration c: Configuration) -> some View { c.label.frame(maxWidth: .infinity).padding(.vertical, 14).background(Color(.tertiarySystemFill).opacity(c.isPressed ? 0.6 : 1), in: Capsule()) } }
