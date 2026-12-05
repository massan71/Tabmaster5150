import AVFoundation
import SwiftUI

enum NoteNames {
    static let en = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"]
    static let it = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"]

    static func label(_ midi: Int, notation: String) -> String {
        let pc = ((midi % 12) + 12) % 12
        let oct = midi / 12 - 1
        switch notation {
        case "it": return "\(it[pc])\(oct)"
        case "en": return "\(en[pc])\(oct)"
        default: return "\(it[pc])\(oct) (\(en[pc])\(oct))"
        }
    }
}

/// Microphone pitch detection (autocorrelation, same algorithm as the web tuner).
final class TunerEngine: ObservableObject {
    @Published var midi: Int?
    @Published var cents = 0
    @Published var frequency: Double = 0
    @Published var status = L.t("Suona una corda")
    @Published var a4: Double = UserDefaults.standard.double(forKey: "a4") == 0 ? 440 : UserDefaults.standard.double(forKey: "a4") {
        didSet { UserDefaults.standard.set(a4, forKey: "a4") }
    }

    private let engine = AVAudioEngine()
    private var history: [Double] = []
    private var lastAnalysis = Date.distantPast

    func start() {
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: startEngine()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .audio) { ok in
                DispatchQueue.main.async { ok ? self.startEngine() : self.denied() }
            }
        default: denied()
        }
    }

    private func denied() {
        status = L.t("Microfono non consentito: abilitalo in Impostazioni di Sistema → Privacy e sicurezza → Microfono.")
    }

    private func startEngine() {
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else { status = L.t("Nessun microfono disponibile."); return }
        let rate = format.sampleRate
        input.installTap(onBus: 0, bufferSize: 4096, format: format) { [weak self] buffer, _ in
            guard let self, let ch = buffer.floatChannelData?[0] else { return }
            let now = Date()
            if now.timeIntervalSince(self.lastAnalysis) < 0.08 { return }
            self.lastAnalysis = now
            let n = min(Int(buffer.frameLength), 2048)
            let samples = Array(UnsafeBufferPointer(start: ch, count: n))
            let f = TunerEngine.detectPitch(samples, sampleRate: rate)
            DispatchQueue.main.async { self.update(f) }
        }
        do {
            try engine.start()
        } catch {
            status = L.t("Impossibile avviare il microfono") + ": \(error.localizedDescription)"
        }
    }

    func stop() {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
    }

    private func update(_ f: Double) {
        guard f > 30, f < 1500 else { return }
        history.append(f)
        if history.count > 5 { history.removeFirst() }
        let freq = history.sorted()[history.count / 2]
        let m = 69 + 12 * log2(freq / a4)
        let r = Int(m.rounded())
        midi = r
        cents = Int(((m - Double(r)) * 100).rounded())
        frequency = freq
        status = abs(cents) <= 3 ? L.t("✓ intonata") : cents > 0 ? "+\(cents) cent (\(L.t("crescente, allenta")))" : "\(cents) cent (\(L.t("calante, tira")))"
    }

    static func detectPitch(_ input: [Float], sampleRate: Double) -> Double {
        var size = input.count
        if size < 64 { return -1 }
        var rms: Float = 0
        for v in input { rms += v * v }
        rms = (rms / Float(max(size, 1))).squareRoot()
        if rms < 0.01 { return -1 }
        var r1 = 0, r2 = size - 1
        let thr: Float = 0.2
        for i in 0..<(size / 2) where abs(input[i]) < thr { r1 = i; break }
        for i in 1..<(size / 2) where abs(input[size - i]) < thr { r2 = size - i; break }
        let b = Array(input[r1..<max(r1 + 1, r2)])
        size = b.count
        var c = [Float](repeating: 0, count: size)
        for i in 0..<size {
            var sum: Float = 0
            for j in 0..<(size - i) { sum += b[j] * b[j + i] }
            c[i] = sum
        }
        var d = 0
        while d < size - 1 && c[d] > c[d + 1] { d += 1 }
        var maxval: Float = -1, maxpos = -1
        for i in d..<size where c[i] > maxval { maxval = c[i]; maxpos = i }
        if maxpos <= 0 || maxpos >= size - 1 { return -1 }
        var t0 = Double(maxpos)
        let x1 = Double(c[maxpos - 1]), x2 = Double(c[maxpos]), x3 = Double(c[maxpos + 1])
        let a = (x1 + x3 - 2 * x2) / 2, bb = (x3 - x1) / 2
        if a != 0 { t0 -= bb / (2 * a) }
        return sampleRate / t0
    }
}

struct TunerView: View {
    @ObservedObject var engine: TunerEngine
    let tuning: [Int]     // high to low, MIDI
    let notation: String

    var body: some View {
        VStack(spacing: 14) {
            Text(engine.midi.map { NoteNames.label($0, notation: notation) } ?? "–")
                .font(.system(size: 52, weight: .heavy, design: .rounded))
                .frame(height: 64)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    LinearGradient(colors: [.red, .orange, .green, .orange, .red], startPoint: .leading, endPoint: .trailing)
                        .clipShape(RoundedRectangle(cornerRadius: 6))
                    Rectangle().fill(.white).frame(width: 2).offset(x: geo.size.width / 2 - 1)
                    RoundedRectangle(cornerRadius: 2)
                        .fill(abs(engine.cents) <= 3 && engine.midi != nil ? Color.white : Color.black)
                        .frame(width: 5, height: geo.size.height + 8)
                        .offset(x: geo.size.width * CGFloat(50 + max(-50, min(50, engine.cents))) / 100 - 2.5)
                        .animation(.easeOut(duration: 0.08), value: engine.cents)
                }
            }
            .frame(height: 30)
            Text(engine.status).foregroundStyle(.secondary).multilineTextAlignment(.center)
            if engine.frequency > 0 { Text(String(format: "%.1f Hz", engine.frequency)).font(.caption).foregroundStyle(.secondary) }
            HStack(spacing: 6) {
                ForEach(Array(tuning.reversed().enumerated()), id: \.offset) { _, m in
                    Text(NoteNames.label(m, notation: notation == "en" ? "en" : "it"))
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(Capsule().fill(m == engine.midi ? Color.orange : Color.secondary.opacity(0.2)))
                }
            }
            HStack {
                Text(L.t("La (A4) ="))
                TextField("440", value: $engine.a4, format: .number).frame(width: 60)
                Text("Hz")
            }
        }
        .padding(20)
        .frame(width: 440)
    }
}
