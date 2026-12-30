// Bei gleichem Rauschbett kann ein früher Impuls die Grenze verschieben
// oder leise Sprache verdecken (1/2). Derselbe Impuls allein (3) und ein
// Rauschabschnitt in Länge und Lage der Sprache (4) prüfen Fehlalarme.
// Die Mischzeiten belegen weder hörbare Wörter noch exakte Sprechgrenzen.
export const levels = [
  {
    durationMs: 33250, seed: 73271, noiseAmplitude: 0.027,
    voiceAtMs: 15390, voiceGain: 0.10,
    burstAtMs: null, burstGain: 0, burstMs: 0
  },
  {
    durationMs: 33250, seed: 73271, noiseAmplitude: 0.027,
    voiceAtMs: 15390, voiceGain: 0.10,
    burstAtMs: 12970, burstGain: 0.69, burstMs: 360
  },
  {
    durationMs: 33250, seed: 73271, noiseAmplitude: 0.027,
    voiceAtMs: null, voiceGain: 0,
    burstAtMs: 12970, burstGain: 0.69, burstMs: 360
  },
  {
    durationMs: 33250, seed: 73271, noiseAmplitude: 0.027,
    voiceAtMs: null, voiceGain: 0,
    burstAtMs: 15390, burstGain: 0.69, burstMs: 11000
  }
];
