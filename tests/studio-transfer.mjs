// 1/2 variieren nur den Effekt über dem Spracheinsatz, 3/4 nur die
// Sprachbeimischung vor einem bis in den Nachlauf reichenden Geräusch.
// Mischzeiten belegen weder Hörbarkeit noch exakte Wortgrenzen.
export const transfer = [
  {
    durationMs: 39170, seed: 463117, noiseAmplitude: 0.046,
    voiceAtMs: 23830, voiceGain: 0.14,
    burstAtMs: null, burstGain: 0, burstMs: 0
  },
  {
    durationMs: 39170, seed: 463117, noiseAmplitude: 0.046,
    voiceAtMs: 23830, voiceGain: 0.14,
    burstAtMs: 23540, burstGain: 0.64, burstMs: 940
  },
  {
    durationMs: 26760, seed: 895091, noiseAmplitude: 0.022,
    voiceAtMs: 1740, voiceGain: 0.08,
    burstAtMs: 12170, burstGain: 0.77, burstMs: 6230
  },
  {
    durationMs: 26760, seed: 895091, noiseAmplitude: 0.022,
    voiceAtMs: null, voiceGain: 0,
    burstAtMs: 12170, burstGain: 0.77, burstMs: 6230
  }
];
