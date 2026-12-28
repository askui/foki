import SwiftUI
import VisionKit

struct PairView: View {
    @EnvironmentObject var m: Model
    @State private var scan = false
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Spacer(); Text("Connect your computer").font(.largeTitle.bold())
            Text("1. Open Foki on your computer.\n2. Open Settings, General, and press \"Connect a phone\".\n3. Scan the code with this phone.").lineSpacing(6)
            Text("Both must be in the same Wi-Fi. No cloud is between them.").foregroundStyle(.secondary)
            if !m.message.isEmpty { Text(m.message).foregroundStyle(.red) }
            Spacer()
            if m.busy { ProgressView("Connecting").frame(maxWidth: .infinity) } else {
                if DataScannerViewController.isSupported { Button("Scan the code") { m.message = ""; scan = true }.buttonStyle(Main()) }
                PasteButton(payloadType: String.self) { t in if let s = t.first { Task { @MainActor in await m.pair(s) } } }.frame(maxWidth: .infinity)
            }
        }.padding(26).sheet(isPresented: $scan) { Scanner { t in scan = false; Task { await m.pair(t) } }.ignoresSafeArea() }
    }
}

struct Scanner: UIViewControllerRepresentable {
    let found: (String) -> Void
    func makeCoordinator() -> C { C(found) }
    func makeUIViewController(context: Context) -> DataScannerViewController { let v = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])], isHighlightingEnabled: true); v.delegate = context.coordinator; return v }
    func updateUIViewController(_ v: DataScannerViewController, context: Context) { try? v.startScanning() }
    static func dismantleUIViewController(_ v: DataScannerViewController, coordinator: C) { v.stopScanning() }
    final class C: NSObject, DataScannerViewControllerDelegate {
        private var found: ((String) -> Void)?
        init(_ f: @escaping (String) -> Void) { found = f }
        func dataScanner(_ s: DataScannerViewController, didAdd l: [RecognizedItem], allItems: [RecognizedItem]) { for case .barcode(let b) in l { if let t = b.payloadStringValue, Computer.read(t) != nil, let f = found { found = nil; f(t) } } }
    }
}
