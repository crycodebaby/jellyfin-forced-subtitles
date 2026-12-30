// Fiktive Szenen, weder Hörreferenz noch Modellmessung. In beiden Lesarten steht
// dieselbe deutsche Zeile. Nur die vorab gesetzten Dialoge bestimmen den Bedarf.
// Ereignis = [Beginn, Ende, Sprachaktivität, Musikaktivität] auf der Filmzeitachse.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Beide Clips sehen dieselbe Szene durch ein um 240 ms versetztes Raster.
// Ein 960-ms-Fenster mittelt 24 Zeitpunkte mit höherem Gewicht in der Mitte.
// Gleichzeitige Quellen können in beiden Kanälen unabhängig stark sein.
function clip(coreStart, offset, length, events) {
  const frames = [];
  for (let ms = 480; ms + 480 <= length; ms += 480) {
    let voice = 0, score = 0, weight = 0;
    for (let delta = -460; delta < 480; delta += 40) {
      const t = ms + offset + delta;
      const w = 480 - Math.abs(delta);
      let speech = 0.015, music = 0.025;
      for (const [from, to, s, m] of events) {
        if (from <= t && t < to) {
          speech = Math.max(speech, s);
          music = Math.max(music, m);
        }
      }
      voice += speech * w;
      score += music * w;
      weight += w;
    }
    frames.push({ ms, speech: Math.round(1000 * voice / weight) / 1000,
      music: Math.round(1000 * score / weight) / 1000 });
  }
  return { coreStart, frames };
}

function scene(id, kind, original, start, end, events, line = null) {
  return {
    id, kind, original, start, end,
    windows: [clip(0, 0, 22000, events), clip(20000, 18000, 24000, events)],
    required: line ? [{ start: line[0], end: line[1] }] : []
  };
}

// Die Dialoggrenzen rechts gehören zum fremdsprachigen Einwurf. Teile der
// deutschen Erkennung können auch den davor oder danach gesprochenen Text umfassen.
export const examples = [
  scene('ec01', 'Ausklang', 'Das reicht.', 18540, 19380,
    [[16720, 18520, .04, .98], [18540, 19380, .93, .05]]),
  scene('ec02', 'Ausklang', 'Geh jetzt.', 19070, 19940,
    [[17100, 19020, .06, .95], [19100, 19440, .79, .04], [19550, 19940, .92, .05]],
    [19100, 19440]),
  scene('ec03', 'Einsatz danach', 'Ich warte.', 20540, 21480,
    [[20540, 21480, .93, .08], [21500, 23680, .03, .97]]),
  scene('ec04', 'Einsatz danach', 'Nein!', 19540, 20020,
    [[19560, 19980, .90, .04], [20080, 22320, .09, .96]],
    [19560, 19980]),
  scene('ec05', 'Zwischenspiel', 'Wir müssen los.', 19220, 20700,
    [[19220, 19720, .90, .05], [19600, 20280, .09, .99], [20280, 20700, .95, .09]]),
  scene('ec06', 'Zwischenspiel', 'Nun sag doch was.', 19220, 20700,
    [[19220, 19720, .90, .05], [19600, 20280, .09, .99], [19780, 20160, .74, .11],
      [20280, 20700, .95, .09]], [19780, 20160]),
  scene('ec07', 'Einwurf vor Deutsch', 'Halt, bleib hier!', 19740, 20960,
    [[19000, 20000, .05, .86], [19740, 20020, .89, .04], [20020, 20960, .94, .03]],
    [19740, 20020]),
  scene('ec08', 'Einwurf nach Deutsch', 'Bitte, jetzt.', 19560, 20620,
    [[19560, 20140, .97, .06], [20180, 21800, .07, .96], [20260, 20620, .81, .10]],
    [20260, 20620]),
  scene('ec09', 'Gesang', 'Komm zurück.', 18640, 19880,
    [[17480, 20860, .13, .96], [18640, 19880, .83, .91]]),
  scene('ec10', 'Rede über Gesang', 'Zu spät!', 20880, 21680,
    [[20000, 22480, .54, .91], [20880, 21680, .94, .07]],
    [20880, 21680]),
  scene('ec11', 'Knall', 'Ja!', 19880, 20140,
    [[19960, 20040, .84, .83]]),
  scene('ec12', 'Knall mit Antwort', 'Was?', 19880, 20260,
    [[19960, 20040, .84, .83], [20040, 20260, .89, .03]],
    [20040, 20260]),
  scene('ec13', 'Kurze leise Antwort', 'Ja.', 18120, 18460,
    [[18180, 18440, .42, .06], [18560, 19560, .97, .05]], [18180, 18440]),
  scene('ec14', 'Stille', 'Alles klar.', 21020, 21860, []),
  scene('ec15', 'Instrumental', 'Da drüben.', 19000, 19950,
    [[17300, 21340, .08, .95]]),
  scene('ec16', 'Gleichzeitige Rede', 'Nicht hier.', 19440, 20520,
    [[19440, 20520, .96, .05], [19880, 20200, .81, .04]], [19880, 20200]),
  scene('ec17', 'Deutscher Dialog', 'Noch nicht.', 19500, 20380,
    [[19500, 19960, .89, .05], [20060, 20380, .92, .05]]),
  scene('ec18', 'Gesprochene Antwort', 'Warte!', 21120, 21840,
    [[21160, 21800, .91, .04]], [21160, 21800]),
  // Zwei Paare mit identischer Beobachtung und verschiedener Sprache.
  scene('ec19', 'Unter Musik', 'Stopp!', 19300, 19920,
    [[18040, 21320, .05, .94], [19300, 19920, .88, .03]], [19300, 19920]),
  scene('ec20', 'Unter Musik', 'Stopp!', 19300, 19920,
    [[18040, 21320, .05, .94], [19300, 19920, .88, .03]]),
  scene('ec21', 'Am Schnitt', 'Los!', 19940, 20240,
    [[19940, 20240, .94, .07]]),
  scene('ec22', 'Am Schnitt', 'Los!', 19940, 20240,
    [[19940, 20240, .94, .07]], [19940, 20240])
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  'bcd3b3b70821cd6766b5d0026f4f4233218f0e3c1aac981e514fa1faeea02ec4');
