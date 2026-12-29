import SwiftUI

/// The accounts of the page Numbers. A press opens one.
struct ClientsView: View {
    @EnvironmentObject var m: Model
    @State private var find = ""
    var body: some View {
        let all = (m.saved.state?.clients ?? []).filter { find.isEmpty || $0.name.localizedCaseInsensitiveContains(find) }
        List {
            ForEach(["trial", "paying", "unpaid", "free", "ended"], id: \.self) { s in let l = all.filter { $0.state == s }; if let first = l.first { Section(first.word + " (\(l.count))") { ForEach(l) { c in NavigationLink { ClientView(id: c.id) } label: {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(alignment: .firstTextBaseline) { Text(c.name); Spacer(minLength: 12); Text(c.amount).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.trailing) }
                    if !c.ends.isEmpty { Text(c.end + Day.name(c.ends)).font(.footnote).foregroundStyle(.secondary) }
                    if !c.flag.isEmpty { Text(c.flag).font(.footnote).foregroundStyle(c.late ? Color.red : .primary).lineLimit(2) }
                }
            } } } } }
            if all.isEmpty { Text("No client has this name.").foregroundStyle(.secondary) }
        }.listStyle(.plain).navigationTitle("Clients").navigationBarTitleDisplayMode(.inline).searchable(text: $find, placement: .navigationBarDrawer(displayMode: .always), prompt: "Find a client")
    }
}

struct ClientView: View {
    @EnvironmentObject var m: Model
    let id: String
    var body: some View {
        if let c = m.saved.state?.clients?.first(where: { $0.id == id }) {
            List {
                VStack(alignment: .leading, spacing: 8) { Text(c.name).font(.title2.bold()); Text(c.word + (c.amount.isEmpty ? "" : " · " + c.amount)).foregroundStyle(.secondary); if !c.flag.isEmpty { Text(c.flag).foregroundStyle(c.late ? Color.red : .primary) } }.padding(.vertical, 6).listRowSeparator(.hidden)
                Row(k: "Plan", v: c.plan); Row(k: c.end.trimmingCharacters(in: .whitespaces), v: c.ends.isEmpty ? "" : Day.name(c.ends)); Row(k: "Last payment", v: c.paid.isEmpty ? "" : Day.name(c.paid)); Row(k: "Last used", v: c.used.isEmpty ? "" : Day.name(c.used))
                ForEach(c.facts, id: \.self) { Row(k: $0.k, v: $0.v) }
                if !c.source.isEmpty { Section("Where this comes from") { Text(c.source).font(.subheadline).foregroundStyle(.secondary); if let u = URL(string: c.link), !c.link.isEmpty { Link("Open " + (u.host ?? "the source"), destination: u) } } }
                AskRow(name: c.name, what: "the account")
            }.listStyle(.plain).navigationBarTitleDisplayMode(.inline)
        } else { Text("This client is not there any more.").foregroundStyle(.secondary) }
    }
}

/// The open deals of the computer.
struct DealsView: View {
    @EnvironmentObject var m: Model
    @State private var find = ""
    var body: some View {
        let all = (m.saved.state?.deals ?? []).filter { find.isEmpty || ($0.name + " " + $0.company).localizedCaseInsensitiveContains(find) }, stages = all.reduce(into: [String]()) { if !$0.contains($1.stage) { $0.append($1.stage) } }
        List {
            ForEach(stages, id: \.self) { s in let l = all.filter { $0.stage == s }; Section((s.isEmpty ? "No stage" : s) + " (\(l.count))") { ForEach(l) { d in NavigationLink { DealView(id: d.id) } label: {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(alignment: .firstTextBaseline) { Text(d.name); Spacer(minLength: 12); Text(d.value).font(.subheadline).monospacedDigit().foregroundStyle(.secondary) }
                    if !d.next.isEmpty { Text(d.next + (d.nextDate.isEmpty ? "" : ", " + Day.name(d.nextDate))).font(.footnote).foregroundStyle(!d.nextDate.isEmpty && d.nextDate < Day.today ? Color.red : .secondary).lineLimit(2) }
                }
            } } } }
            if all.isEmpty { Text("No deal has this name.").foregroundStyle(.secondary) }
        }.listStyle(.plain).navigationTitle("Deals").navigationBarTitleDisplayMode(.inline).searchable(text: $find, placement: .navigationBarDrawer(displayMode: .always), prompt: "Find a deal")
    }
}

struct DealView: View {
    @EnvironmentObject var m: Model
    let id: String
    var body: some View {
        if let d = m.saved.state?.deals?.first(where: { $0.id == id }) {
            List {
                VStack(alignment: .leading, spacing: 8) { Text(d.name).font(.title2.bold()); Text([d.stage, d.value].filter { !$0.isEmpty }.joined(separator: " · ")).foregroundStyle(.secondary); if d.waits { Text("An email waits for your answer") } }.padding(.vertical, 6).listRowSeparator(.hidden)
                Row(k: "Company", v: d.company); Row(k: "Next step", v: d.next); Row(k: "Day of the next step", v: d.nextDate.isEmpty ? "" : Day.name(d.nextDate)); Row(k: "Close date", v: d.close.isEmpty ? "" : Day.name(d.close)); Row(k: "Last activity", v: d.last.isEmpty ? "" : Day.name(d.last))
                if !d.status.isEmpty { Section("Status") { Text(d.status).font(.subheadline) } }
                AskRow(name: d.name, what: "the deal")
            }.listStyle(.plain).navigationBarTitleDisplayMode(.inline)
        } else { Text("This deal is not there any more.").foregroundStyle(.secondary) }
    }
}

struct Row: View { let k: String, v: String; var body: some View { if !v.isEmpty { HStack(alignment: .firstTextBaseline) { Text(k).foregroundStyle(.secondary); Spacer(minLength: 16); Text(v).multilineTextAlignment(.trailing) }.font(.subheadline) } } }

struct AskRow: View {
    @EnvironmentObject var m: Model
    let name: String, what: String
    @State private var ask = false
    var body: some View { Button("Give an agent a task") { ask = true }.buttonStyle(Main()).padding(.vertical, 8).listRowSeparator(.hidden).sheet(isPresented: $ask) { NoteView(title: "What must an agent do for " + name + "?", need: true) { m.write($0 + "\nThis is about " + what + " \"" + name + "\".", agent: true) }.presentationDetents([.medium, .large]) } }
}
