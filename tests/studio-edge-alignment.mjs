import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Unabhängig konstruierte, synthetische Dialoge. Alle Zeiten in ms ab demselben Nullpunkt.
// Zieläußerung und Nachbardialog dienen nur zur Auswertung. Die Erkennung erhält nur die Cues.
function sample(id, kind, original, a, b, target, adjacent) {
  function reading(run, coreStart, [start, end, mixedAudio]) {
    const midpoint = (start + end) / 2;
    const edge = midpoint < coreStart || midpoint >= coreStart + 20000;
    return { run, coreStart, start, end, edge, language: 'de', original,
      ...(mixedAudio ? { mixedAudio: true } : {}) };
  }
  return {
    id, kind,
    cues: [reading('a', 0, a), reading('b', 20000, b)],
    required: target ? [{ start: target[0], end: target[1] }] : [],
    neighbor: [{ start: adjacent[0], end: adjacent[1] }]
  };
}

export const examples = [
  sample('ea01', 'extended', 'Hier lang.', [19140, 19980, true], [18900, 20030],
    [18910, 19110], [20020, 20450]),
  sample('ea02', 'extended', 'Halt dich fest.', [19950, 21110, true], [20030, 20750],
    [20850, 21090], [19500, 19990]),
  sample('ea03', 'shifted', 'Bleib dort.', [19350, 20230], [19590, 20350, true],
    [19810, 20050], [19310, 19510]),
  sample('ea04', 'midpoint', 'Los!', [19570, 20430, true], [19760, 20240, true],
    [19680, 19940], [20180, 20580]),
  sample('ea05', 'half-overlap', 'Komm!', [19100, 19700], [19400, 20000, true],
    [19710, 19990], [19000, 19220]),
  sample('ea06', 'half-overlap', 'Alles klar.', [20100, 20900, true], [20500, 21300],
    [19970, 20180], [21100, 21600]),
  sample('ea07', 'extended', 'Noch mal.', [19610, 20190, true], [19510, 20220, true],
    [20220, 20430], [19300, 19570]),
  sample('ea08', 'extended', 'Wie viel?', [19720, 20900], [20050, 20610],
    [20320, 20530], [19700, 19990]),
  sample('ea09', 'clipped', 'Warte kurz.', [17780, 19500, true], [18000, 18740],
    [17850, 18040], [18830, 19280]),
  sample('ea10', 'clipped', 'Ich geh.', [21440, 22000, true], [21160, 22300, true],
    [21970, 22210], [21000, 21370]),
  sample('ea11', 'extended', 'Schon gut.', [18980, 19610], [18920, 19860, true],
    null, [19630, 19970]),
  sample('ea12', 'extended', 'Passt.', [19840, 21140, true], [20100, 20620],
    null, [19830, 20090]),
  sample('ea13', 'shifted', 'Bitte leise.', [19490, 20310, true], [19220, 20280, true],
    null, [20310, 20680]),
  sample('ea14', 'extended', 'Nimm das.', [19920, 20540], [19880, 20680],
    null, [19670, 19930]),
  sample('ea15', 'midpoint', 'Hier bitte.', [19480, 20520, true], [19900, 20900, true],
    null, [20510, 21010]),
  sample('ea16', 'half-overlap', 'Gleich da.', [19110, 19930], [18700, 19520, true],
    null, [18500, 19070])
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  '5b1eb3039fac3b72149f95f4f08956e22593f6c9330ea61e74342eb81ae75a12');
