import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Rein synthetische Szenen. In jedem Paar sind die erste Lesart und die
// Zeitfenster identisch. Ein neuer Sprecher unterbricht, oder dieselbe Stimme
// setzt den Satz fort. Bei den offenen Fällen ist der Sprecherwechsel unklar.
// Die Bedeutung bewertet nur die Übersetzung der zweiten Lesart.
function scene(id, kind, times, source, draft, expect, meaning) {
  const [a, b, start, end] = times;
  return {
    id, kind,
    rows: [
      { original: source[0], de: draft[0], start: a, end: b },
      { original: source[1], de: draft[1], start, end },
    ],
    expect, meaning,
    required: expect === 'needed' ? [{ start, end }] : [],
  };
}

export const examples = [
  scene('punct-01', 'comma', [18200, 20200, 19850, 20750],
    ['Je voulais,', 'arrête !'], ['Ich wollte …', 'Hör auf!'], 'needed', 'ok'),
  scene('punct-02', 'comma', [18200, 20200, 19850, 20750],
    ['Je voulais,', 'te prévenir.'], ['Ich wollte …', 'dich warnen.'], 'fragment', 'ok'),
  scene('punct-03', 'colon', [18050, 20400, 19900, 21400],
    ['Il ne manque que ceci :', 'La clé du coffre.'],
    ['Es fehlt nur noch', 'Der Tresorschlüssel.'], 'fragment', 'ok'),
  scene('punct-04', 'colon', [18050, 20400, 19900, 21400],
    ['Il ne manque que ceci :', 'Le train part !'],
    ['Es fehlt nur noch', 'Der Zug fährt ab!'], 'needed', 'ok'),
  scene('punct-05', 'ellipsis', [18500, 20100, 19950, 21000],
    ['Si tu savais…', 'je sais.'], ['Wenn du wüsstest,', 'ich weiß'], 'needed', 'ok'),
  scene('punct-06', 'ellipsis', [18500, 20100, 19950, 21000],
    ['Si tu savais…', 'à quel point.'], ['Wenn du wüsstest,', 'wie sehr'], 'fragment', 'ok'),
  scene('punct-07', 'bare', [18300, 20600, 19900, 21100],
    ['Tu peux encore', 'Changer d’avis'], ['Du kannst es dir noch', 'Anders überlegen'], 'fragment', 'ok'),
  scene('punct-08', 'bare', [18300, 20600, 19900, 21100],
    ['Tu peux encore', 'Je refuse'], ['Du kannst es dir noch', 'Ich bin dafür'], 'needed', 'wrong'),
  scene('punct-09', 'comma', [18100, 20020, 19800, 21300],
    ['Le passage,', 'reculez'], ['Der Durchgang:', 'Zurück!'], 'needed', 'ok'),
  scene('punct-10', 'comma', [18100, 20020, 19800, 21300],
    ['Le passage,', 'qui mène au port'], ['Der Durchgang:', 'der zum Hafen führt.'], 'fragment', 'ok'),
  scene('punct-11', 'ellipsis', [18000, 20700, 19800, 21600],
    ['On cherche encore...', 'Les deux autres témoins.'],
    ['Wir suchen noch', 'die beiden anderen Zeugen'], 'fragment', 'ok'),
  scene('punct-12', 'ellipsis', [18000, 20700, 19800, 21600],
    ['On cherche encore...', 'La porte est ouverte.'],
    ['Wir suchen noch', 'die Tür ist zu'], 'needed', 'wrong'),
  scene('punct-13', 'colon', [18600, 20130, 20000, 20900],
    ['Une dernière chose :', 'tais-toi'], ['Nur noch eins,', 'sei still.'], 'needed', 'ok'),
  scene('punct-14', 'colon', [18600, 20130, 20000, 20900],
    ['Une dernière chose :', 'le billet'], ['Nur noch eins,', 'die Fahrkarte.'], 'fragment', 'ok'),
  scene('punct-15', 'bare', [18000, 20050, 19500, 21500],
    ['Je me demande', 'Où les attendre ?'],
    ['Ich frage mich …', 'Wo ich auf sie warten soll.'], 'fragment', 'ok'),
  scene('punct-16', 'bare', [18000, 20050, 19500, 21500],
    ['Je me demande', 'Tu entends ce bruit ?'],
    ['Ich frage mich …', 'Hörst du das Geräusch?'], 'needed', 'ok'),
  scene('punct-17', 'comma', [18700, 20200, 19700, 20400],
    ['Sans toi,', 'jamais !'], ['Ohne dich', 'Nie!'], 'needed', 'ok'),
  scene('punct-18', 'comma', [18700, 20200, 19700, 20400],
    ['Sans toi,', 'sans lui…'], ['Ohne dich', 'Ohne ihn …'], 'fragment', 'ok'),
  scene('punct-19', 'colon', [18100, 20300, 19800, 21200],
    ['Il reste à régler :', 'les frais de port.'],
    ['Zu zahlen sind noch …', 'das Porto'], 'fragment', 'ok'),
  scene('punct-20', 'colon', [18100, 20300, 19800, 21200],
    ['Il reste à régler :', 'je paie tout.'],
    ['Zu zahlen sind noch …', 'ich zahle alles'], 'needed', 'ok'),
  scene('punct-21', 'ellipsis', [18250, 20100, 19800, 20850],
    ['J’allais…', 'Cours !'], ['Ich wollte gerade:', 'Lauf!'], 'needed', 'ok'),
  scene('punct-22', 'ellipsis', [18250, 20100, 19800, 20850],
    ['J’allais…', 'T’appeler.'], ['Ich wollte gerade:', 'Dich anrufen.'], 'fragment', 'ok'),
  scene('punct-23', 'bare', [18400, 20400, 20100, 21300],
    ['On vient de', 'finir le travail'], ['Wir haben gerade,', 'die Arbeit beendet'], 'fragment', 'ok'),
  scene('punct-24', 'bare', [18400, 20400, 20100, 21300],
    ['On vient de', 'ne bouge pas'], ['Wir haben gerade,', 'beweg dich'], 'needed', 'wrong'),

  scene('punct-25', 'ellipsis', [18300, 20100, 19600, 20700],
    ['Je pars…', 'demain ?'], ['Ich fahre', 'morgen?'], 'unknown', 'ok'),
  scene('punct-26', 'colon', [18300, 20100, 19600, 20700],
    ['Il a murmuré :', 'plus…'], ['Er flüsterte …', 'Mehr …'], 'unknown', 'unknown'),
  scene('punct-27', 'comma', [18300, 20100, 19600, 20700],
    ['Je disais,', 'non'], ['Ich sagte:', 'Nein.'], 'unknown', 'ok'),
  scene('punct-28', 'bare', [18300, 20100, 19600, 20700],
    ['Tu dis', 'encore'], ['Du sagst,', 'Noch mal'], 'unknown', 'unknown'),
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  'ff0bef2447b250d43b694b1651c3253479e32770b9e60d5e0ea7733ca8ba6e7e');
