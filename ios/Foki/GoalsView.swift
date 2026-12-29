import SwiftUI
import Charts

/// The vision, the objectives and their key results. A press on a key result opens it.
struct GoalsView: View {
    @EnvironmentObject var m: Model
    var body: some View {
        let goals = m.saved.state?.goals ?? []
        NavigationStack {
            List {
                if let v = m.saved.state?.vision, !v.isEmpty { Section("Vision") { Text(v).font(.title3.bold()) } }
                ForEach(goals) { g in Section {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .firstTextBaseline) { Text(g.text).font(.headline); Spacer(minLength: 12); if let s = g.share { Text("\(s)%").font(.headline).monospacedDigit() } }
                        if let s = g.share { Bar(share: s) }
                        if let d = g.detail, !d.isEmpty { Text(d).font(.subheadline).foregroundStyle(.secondary) }
                    }.padding(.vertical, 4)
                    ForEach(g.results.map(m.saved.number)) { r in NavigationLink(value: r.id) { KeyRow(r: r) } }
                } header: { Text((g.id == "end" ? "Goal for 1 year" : g.id == "other" ? "More" : "Objective") + ((g.by ?? "").isEmpty ? "" : " by " + (g.by ?? ""))) } }
                if goals.isEmpty { Text("Set your goals on your computer.").foregroundStyle(.secondary) }
            }.listStyle(.plain).toolbar(.hidden, for: .navigationBar).modifier(Clear()).navigationDestination(for: String.self) { id in KeyView(id: id) }
        }
    }
}

struct Bar: View {
    let share: Int
    var body: some View { GeometryReader { g in ZStack(alignment: .leading) { Capsule().fill(Color(.tertiarySystemFill)); Capsule().fill(Color.primary).frame(width: g.size.width * CGFloat(min(max(share, 0), 100)) / 100) } }.frame(height: 5).accessibilityLabel("\(share) percent") }
}

struct KeyRow: View {
    let r: KeyResult
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(r.name)
            HStack { Text(r.value.isEmpty ? "Not measured" : r.value + (r.target.isEmpty ? "" : " → " + r.target)); Spacer(); if let s = r.share { Text("\(s)%").monospacedDigit() } }.font(.footnote).foregroundStyle(.secondary)
            if let s = r.share { Bar(share: s) }
        }.padding(.vertical, 2)
    }
}

/// One key result: the value, how it moves, where it comes from, and the work for it.
struct KeyView: View {
    @EnvironmentObject var m: Model
    let id: String
    @State private var ask: Ask?
    enum Ask: String, Identifiable { case number, agent; var id: String { rawValue } }
    var body: some View {
        if let k = m.saved.state?.goals.flatMap(\.results).first(where: { $0.id == id }) {
            let r = m.saved.number(k), h = k.hist ?? []
            List {
                VStack(alignment: .leading, spacing: 10) {
                    Text(r.name).font(.title2.bold())
                    HStack(alignment: .firstTextBaseline) { Text(r.value.isEmpty ? "Not measured" : r.value).font(.largeTitle.bold()).monospacedDigit(); if !r.target.isEmpty { Text((r.low == true ? "target at most " : "of ") + r.target).foregroundStyle(.secondary) } }
                    if let s = r.share { Bar(share: s) }
                    Text([r.share.map { "\($0)% of the target" } ?? "", left(r.by), (r.date ?? "").isEmpty ? "" : "value of " + (r.date ?? "")].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(!r.by.isEmpty && r.by < Day.today && (r.share ?? 0) < 100 ? Color.red : .secondary)
                }.padding(.vertical, 6).listRowSeparator(.hidden)
                if h.count > 1 {
                    Section("Progress") { Chart(h, id: \.date) { p in LineMark(x: .value("Day", Day.date(p.date) ?? Date()), y: .value("Value", p.value)); PointMark(x: .value("Day", Day.date(p.date) ?? Date()), y: .value("Value", p.value)).symbolSize(18) }.foregroundStyle(Color.primary).chartXAxis { AxisMarks(values: .automatic(desiredCount: 3)) }.frame(height: 150).padding(.vertical, 8) }
                } else { Section("Progress") { Text("The line starts with the second value.").foregroundStyle(.secondary) } }
                if let s = r.source, !s.isEmpty { Section("Where the number comes from") { Text(s).font(.subheadline) } }
                Section("Work for it") {
                    ForEach(k.tasks ?? []) { t in HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: t.state == "done" ? "checkmark.circle.fill" : t.state == "working" ? "circle.dotted" : t.state == "stuck" ? "exclamationmark.circle" : "circle").foregroundStyle(t.state == "stuck" ? Color.red : .secondary); VStack(alignment: .leading, spacing: 2) { Text(t.title); Text(["done": "Done", "working": "An agent works on it", "stuck": "Needs your step"][t.state] ?? "Open").font(.footnote).foregroundStyle(.secondary) } } }
                    ForEach(m.saved.added.filter { $0.goal == id }) { c in HStack(spacing: 10) { Image(systemName: "arrow.up.circle").foregroundStyle(.secondary); Text(c.title) } }
                    if (k.tasks ?? []).isEmpty, !m.saved.added.contains(where: { $0.goal == id }) { Text("No work for this key result yet.").foregroundStyle(.secondary) }
                }
                VStack(spacing: 10) {
                    if r.hand == true { Button(r.value.isEmpty ? "Enter the number" : "Enter the new number") { ask = .number }.buttonStyle(Main()); Button("Give an agent a task") { ask = .agent }.buttonStyle(Quiet()) } else { Button("Give an agent a task") { ask = .agent }.buttonStyle(Main()) }
                }.padding(.vertical, 8).listRowSeparator(.hidden)
            }.listStyle(.plain).navigationBarTitleDisplayMode(.inline)
                .sheet(item: $ask) { a in
                    if a == .number { NoteView(title: "What is the number today?", need: true) { m.measure(k, $0) }.presentationDetents([.medium]) }
                    else { NoteView(title: "What must an agent do for it?", need: true) { m.write($0, agent: true, goal: id) }.presentationDetents([.medium, .large]) }
                }
        } else { Text("This key result is not there any more.").foregroundStyle(.secondary) }
    }
    func left(_ by: String) -> String {
        guard let d = Day.date(by), let t = Day.date(Day.today), let n = Calendar.current.dateComponents([.day], from: t, to: d).day else { return "" }
        return n < 0 ? "ended on " + by : n == 0 ? "ends today" : "\(n) \(n == 1 ? "day" : "days") left"
    }
}
