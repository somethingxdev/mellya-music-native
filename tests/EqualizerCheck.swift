// Run on macOS: swift tests/EqualizerCheck.swift ios/MellyaMusic/Media/demo-first.m4a
import AVFoundation
import Foundation

func rms(url: URL, bypass: Bool) throws -> Double {
    let file = try AVAudioFile(forReading: url)
    let format = file.processingFormat
    let engine = AVAudioEngine()
    let player = AVAudioPlayerNode()
    let eq = AVAudioUnitEQ(numberOfBands: 1)
    eq.bands[0].filterType = .parametric
    eq.bands[0].frequency = 220
    eq.bands[0].bandwidth = 1
    eq.bands[0].gain = -12
    eq.bands[0].bypass = bypass
    engine.attach(player)
    engine.attach(eq)
    engine.connect(player, to: eq, format: format)
    engine.connect(eq, to: engine.mainMixerNode, format: format)
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    player.scheduleFile(file, at: nil)
    try engine.start()
    defer { engine.stop() }
    player.play()
    let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4096)!
    var power = 0.0, count = 0
    for block in 0..<12 {
        guard try engine.renderOffline(4096, to: buffer) == .success else {
            throw NSError(domain: "Offline render failed", code: 1)
        }
        if block == 0 { continue } // Discard startup transients.
        for sample in UnsafeBufferPointer(start: buffer.floatChannelData![0], count: Int(buffer.frameLength)) {
            power += Double(sample) * Double(sample)
            count += 1
        }
    }
    return sqrt(power / Double(count))
}

let url = URL(fileURLWithPath: CommandLine.arguments[1])
let reference = try rms(url: url, bypass: true)
let filtered = try rms(url: url, bypass: false)
let delta = 20 * log10(filtered / reference)
print("220 Hz EQ: \(delta) dB relative to bypass")
precondition(reference > 0 && abs(delta + 12) < 1, "Expected −12 dB ±1 dB")
