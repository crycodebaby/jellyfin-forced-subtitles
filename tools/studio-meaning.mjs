// Advisory French/German contrasts. No model verdict or reference enters
// these checks. A warning asks for listening, never rewrites or drops a cue.
const normalize = s => typeof s === 'string' ? s.normalize('NFKC').replaceAll('’',"'").trim() : '';
const words = s => s.toLowerCase().match(/[\p{L}\p{M}]+|\p{Nd}+/gu) ?? [];
const any = (tokens, pattern) => tokens.some(t => pattern.test(t));
const counts = {
    fr:'zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize',
    de:'null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn'
};
const numbers = Object.fromEntries(Object.entries(counts).map(([k,s])=>[k,s.split(' ')]));
const units = new Map([
    ['seconde','sekunde'], ['minute','minute'], ['heure','stunde'], ['jour','tag'],
    ['semaine','woche'], ['mois','monat'], ['année','jahr']
]);
function timeUnits(tokens, language) {
    return tokens.flatMap(t => {
        if (language === 'fr') return units.get(t) ?? units.get(t.replace(/s$/,'')) ?? [];
        return [...units.values()].filter(unit=>t === unit || t === unit+'n' || t === unit+'e' || t === unit+'en');
    });
}
function quantities(tokens, lang) {
    return tokens.flatMap((token,index) => {
        if (/^\d+$/.test(token)) return [Number(token)];
        const n = numbers[lang].indexOf(token);
        // French un and German ein can just be indefinite articles.
        const one = lang === 'fr' ? /^une?$/ : /^ein(?:e|en|em|er|es)?$/;
        if (one.test(token) && tokens[index+1] && timeUnits([tokens[index+1]],lang).length) return [1];
        return n < 0 || (n === 1 && tokens.length !== 1) ? [] : [n];
    });
}

export function meaningWarnings(row) {
    const source = normalize(row.original), target = normalize(row.de);
    if (!source || !target) return [];
    const language = (row.sourceLanguage || row.language || '').toString().toLowerCase().split('-')[0];
    const warnings = [];
    if (/^(de|ger|deu)$/.test(language)) return ['Deutschen Ausgangstext gegenhören.'];
    if (['mixed','mul'].includes(language)) return ['Nur den fremdsprachigen Teil übersetzen.'];
    if (!['fr','fra','fre'].includes(language)) return warnings;
    const fr = words(source), de = words(target);
    if (!fr.length || !de.length) return warnings;

    const negativeFr = any(fr,/^(non|jamais|rien|aucune?|ni)$/) ||
        fr.some((t,i)=>t==='pas' && !/^(un|deux|le|les|chaque|ses|mes|tes)$/.test(fr[i-1])) ||
        (fr.includes('personne') && !any(fr,/^(une|la|cette)$/)) ||
        (fr.includes('plus') && any(fr,/^(ne|n)$/));
    const negativeDe = any(de,/^(nein|nicht|nichts|nie|niemals|niemand(?:en|em)?|kein(?:e|en|em|er|es)?|weder)$/);
    // Do not infer the meaning of fixed expressions from an isolated 'pas'.
    const idiom = /\b(?:pas mal|pas de problème|pourquoi pas|n[' ]est ce pas)\b/u.test(fr.join(' '));
    if (negativeFr !== negativeDe && !idiom) warnings.push('Verneinung oder Kurzantwort abgleichen.');
    if (any(fr,/^(tu|toi|ton|ta|tes)$/) && /(?:^|[^\p{L}])(?:Sie|Ihnen|Ihr(?:e|en|em|er|es)?)(?!\p{L})/u.test(target) ||
        any(fr,/^(vous|vos|votre)$/) && any(de,/^(du|dir|dich|dein(?:e|en|em|er|es)?)$/)) {
        warnings.push('Anrede und Anzahl der Angesprochenen prüfen.');
    }
    const a = quantities(fr,'fr'), b = quantities(de,'de');
    if (a.length && b.length && (a.length !== b.length || a.some((n,i)=>n !== b[i]))) {
        warnings.push('Zahlwörter und Reihenfolge abgleichen.');
    }
    const before = timeUnits(fr,'fr'), after = timeUnits(de,'de');
    if (before.length && after.length && before.join() !== after.join()) {
        warnings.push('Zeiteinheiten und mögliche Umrechnung prüfen.');
    }
    const directions = fr.filter(t=>t==='gauche' || t==='droite').map(t=>t==='gauche'?'links':'rechts');
    const translated = de.filter(t=>t==='links' || t==='rechts');
    if (directions.length && translated.length && directions.join() !== translated.join()) {
        warnings.push('Richtungsangabe prüfen.');
    }
    // Both languages share words (e.g. 'hier'). Require a copied phrase
    // with an explicit German signal before warning about the German part.
    const phrases = new Set(de.slice(1).map((w,i)=>de[i]+' '+w));
    if (fr.some((w,i)=>i && phrases.has(fr[i-1]+' '+w) &&
        any([fr[i-1],w],/^(ich|du|wir|jetzt|bitte|warte|danke|nicht|nein|komm|geh|und|ist|der|das|den|die)$/))) {
        warnings.push('Bereits deutschen Teil beim Sprachwechsel prüfen.');
    }
    if (/[♪♫♬]/u.test(source) || /^(?:musique|bruit|silence|applaudissements|chant)$/u.test(fr.join(' '))) {
        warnings.push('Dialog von Gesang und Geräuschen unterscheiden.');
    }
    return warnings;
}
