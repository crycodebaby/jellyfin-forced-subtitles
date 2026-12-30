import test from 'node:test';
import assert from 'node:assert/strict';
import { languageConcerns } from '../tools/studio-language.mjs';

const proposal = Object.freeze({
    status: 'foreign', language: 'fr', sourceLanguage: 'fr', original: 'Oui !', de: 'Ja!',
    start: 100, end: 300, audit: 'ok',
});

const check = changes => languageConcerns(Object.freeze({ ...proposal, ...changes }));

test('inline formatting does not split a copied word or a number', () => {
    assert.ok(check({ original:'Oui', de:'O<b>ui</b>' }).length);
    assert.deepEqual(check({ original:'De 12', de:'Von 1<i>2</i>' }), []);
});

test('short replies survive without a minimum length or a Latin source alphabet', () => {
    for (const [language, original, de] of [
        ['fr', 'Oui !', 'Ja!'], ['ja', 'え？', 'Was?'], ['zh', '不', 'Nein.'],
        ['ar', 'نعم', 'Ja.'], ['he', 'כן', 'Ja.'], ['ru', 'Я.', 'Ich.'], ['es', '¡Sí!', 'Ja!'],
    ]) assert.deepEqual(check({ language, sourceLanguage: language, original, de }), []);
});

test('ISO aliases agree and an omitted target tag is not an independent verdict', () => {
    assert.deepEqual(check({ sourceLanguage: 'fre', otherLanguage: 'fr-CA', targetLanguage: 'ger' }), []);
    assert.deepEqual(check({ language: 'fra', targetLanguage: 'de-AT' }), []);
    assert.deepEqual(check({ meaning: 'unverified' }), []);
    assert.deepEqual(check({ sourceLanguage: undefined }), []);
    assert.deepEqual(check({ sourceLanguage: null }), []);
    assert.ok(check({ sourceLanguage: undefined, language: 'de' }).length);
    assert.ok(check({ sourceLanguage: undefined, language: 'und' }).length);
    assert.ok(check({ sourceLanguage: undefined, otherLanguage: 'it' }).length);
    assert.deepEqual(languageConcerns(proposal), []);
    assert.equal(proposal.meaning, undefined);
});

test('German, uncertain and unsupported language claims always lead to review', () => {
    for (const field of ['language', 'sourceLanguage']) {
        for (const value of [undefined, null, '', true, 'de', 'de-AT', 'GER', 'deu', 'und', 'zxx',
            'mul', 'mixed', 'fictional', 'qya', 'tlh', 'xx', 'zz', 'xxx', 'fr/de', 'xx-YY']) {
            if (field === 'sourceLanguage' && value == null) continue;
            assert.ok(check({ [field]: value }).length, field + ' ' + value);
        }
    }
    for (const language of ['tlh', 'qya', 'zz', 'xxx', 'de', 'und']) {
        assert.ok(check({ language, sourceLanguage: language }).length);
    }
    for (const status of [undefined, 'unclear', 'german', 'overlap', 'music']) {
        assert.ok(check({ status }).length);
    }
    assert.ok(languageConcerns(null).length);
});

test('contradictory hints and mixed passages retain a reason even after a second decode', () => {
    for (const changes of [
        { sourceLanguage: 'es' }, { language: 'de' }, { otherLanguage: 'de' }, { otherLanguage: 'it' },
        { conflict: true }, { language: 'de', original: 'Warte, oui!', sourceLanguage: 'mixed' },
        { autoLanguage: 'es', languageRetry: true },
    ]) assert.ok(check({ ...changes, speechConfirmed: true }).length);
});

test('explicit wrong or unknown target, copied text and non-German scripts need review', () => {
    for (const targetLanguage of ['fr', 'en-GB', 'und', 'mixed', 'tlh', 'zz', '']) {
        assert.match(check({ targetLanguage }).join(' '), /Zielsprache/);
    }
    assert.match(check({ de: '„ＯＵＩ“.' }).join(' '), /Original/);
    assert.ok(check({ de: 'Да.', targetLanguage: 'de' }).length);
    assert.deepEqual(check({ de: 'Ja, Настя.' }), []);
});

test('no text, stage directions, music symbols and formatting alone are not utterances', () => {
    for (const field of ['original', 'de']) {
        for (const value of [undefined, null, {}, ' ', '…!?', '♪', '[Noise]', '<i>…</i>', '\u200b\u0300']) {
            assert.ok(check({ [field]: value }).length);
        }
    }
    assert.deepEqual(check({ original: '♪ Oui !' }), []);
});

test('SRT commands, entities and invisible letters cannot masquerade as dialogue', () => {
    for (const field of ['original', 'de']) {
        for (const value of ['{\\an8}', '{\\b1\\pos(10,20)}', '\\N\\h', '&nbsp;', '&#160;', '&#x00a0;',
            '&#x200b;', '&#x3164;', '\u3164', '\u115f', '&lt;i&gt;', '<i>{\\an2} &nbsp; &#32;</i>']) {
            assert.match(check({ [field]: value }).join(' '), /Wortlaut/, field + ' ' + value);
        }
    }
    assert.deepEqual(check({ original: '{\\an8}<i>Oui !</i>', de: 'Ja&nbsp;!' }), []);
    assert.deepEqual(check({ original: '&#x627;', language: 'ar', sourceLanguage: 'ar' }), []);
});

test('ordered numerical warnings survive a positive model audit', () => {
    for (const [original, de] of [
        ['De 3 à 5.', 'Von 5 bis 3.'], ['Salle 12.', 'Raum 21.'], ['Encore !', 'Noch 2!'],
        ['2, 2 et 4.', '2 und 4.'], ['Moins −5 degrés.', '5 Grad.'],
    ]) assert.match(check({ original, de }).join(' '), /Zahlen/);
    assert.deepEqual(check({ original: 'Prix １２.５', de: 'Preis 12,5' }), []);
    assert.deepEqual(check({ language: 'ar', sourceLanguage: 'ar', original: 'غرفة ١٢', de: 'Zimmer 12' }), []);
    assert.deepEqual(check({ language: 'hi', sourceLanguage: 'hi', original: 'कमरा १२', de: 'Zimmer 12' }), []);
    assert.match(check({ original: 'غرفة ١٢', de: 'Zimmer 21' }).join(' '), /Zahlen/);
});

test('warnings accumulate, never overwrite the worker and never infer meaning from pronouns', () => {
    for (const audit of [undefined, 'uncertain', 'meaning', 'invented']) assert.ok(check({ audit }).length);
    for (const meaning of ['wrong', 'uncertain']) assert.ok(check({ meaning }).length);
    const reasons = check({ sourceLanguage: 'de', targetLanguage: 'en', original: 'Deux 2.', meaning: 'wrong' });
    assert.ok(reasons.length >= 4);
    assert.ok(reasons.every(text => typeof text === 'string' && text.trim()));
    assert.deepEqual(check({ original: 'Vous venez ?', de: 'Kommt ihr?' }), []);
    assert.deepEqual(check({ original: "N'est-ce pas ?", de: 'Oder?' }), []);
});
