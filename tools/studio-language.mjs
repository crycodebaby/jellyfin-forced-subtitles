// Conservative set of language hints accepted for this worker. A syntactically
// valid code alone (including private-use or fictional languages) proves little.
const supported = new Set((
    'af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fil fo fr gl gu ha haw he hi hr ' +
    'ht hu hy id is it ja jv ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt my nb ne nl nn no oc ' +
    'pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tr tt uk ur uz vi yi yo yue zh'
).split(' '));

function languageHint(value) {
    if (typeof value !== 'string' || !/^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(value)) return null;
    try {
        const { language } = new Intl.Locale(value);
        return supported.has(language) ? language : null;
    } catch {
        return null;
    }
}

// Keep visible letters, not the names of markup tags, entities or ASS commands.
const entities = new Map(Object.entries({
    lt: '<', gt: '>', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
}));

function text(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/&(#x[a-f0-9]+|#[0-9]+|[a-z][a-z0-9]*);/giu, (_, name) => {
        if (name[0] !== '#') return entities.get(name) ?? ' ';
        const point = Number(/^#x/i.test(name) ? '0' + name.slice(1) : name.slice(1));
        return point <= 0x10ffff ? String.fromCodePoint(point) : ' ';
    }).normalize('NFKC').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '')
        .replace(/<[^<>]*>|\{\\[^{}]*\}/gu, '')
        .replace(/\\[Nnh]|\[[^\[\]]*\]/gu, ' ').trim();
}

const words = value => value.toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, ' ').trim();

// Decimal digits in Unicode are ordered in contiguous groups of ten.
function decimalDigit(char) {
    const point = char.codePointAt(0);
    if (point < 128) return char;
    let first = point;
    while (/\p{Nd}/u.test(String.fromCodePoint(first - 1))) first--;
    return (point - first) % 10;
}

// A warning, never an automatic correction. Preserve order and repetitions.
// Decimal punctuation often changes on the way to German.
function numbers(value) {
    return (value.replaceAll('−', '-').match(/[+-]?\p{Nd}+(?:[.,]\p{Nd}+)*/gu) ?? [])
        .join(' ').replaceAll(',', '.').replace(/\p{Nd}/gu, decimalDigit);
}

// For proposed foreign-language rows only. [] means no mechanical warning.
// The worker usually supplies neither targetLanguage nor an independent
// meaning verdict. Even audit === 'ok' is not a semantic acceptance.
export function languageConcerns(row) {
    if (!row || row.status !== 'foreign') return ['Keine eindeutig fremdsprachige Äußerung.'];
    const reasons = [];
    // Older rows can lack the model tag. Match v3's fallback only for absence.
    const source = languageHint(row.sourceLanguage ?? row.language);
    const heard = languageHint(row.language);
    const hints = [source, heard];
    if (row.otherLanguage != null) hints.push(languageHint(row.otherLanguage));
    if (row.autoLanguage != null || row.languageRetry) hints.push(languageHint(row.autoLanguage));

    if (row.sourceLanguage === 'mixed' || row.sourceLanguage === 'mul') {
        reasons.push('Sprachwechsel prüfen und nur den fremdsprachigen Teil übersetzen.');
    } else if (!source) reasons.push('Ausgangssprache fehlt oder ist unklar.');
    if (!heard || hints.slice(2).includes(null)) reasons.push('Sprachhinweis der Erkennung fehlt oder ist unklar.');
    if (hints.includes('de')) reasons.push('Hinweis auf deutschen Dialog. Gegenhören.');
    if (row.conflict || new Set(hints.filter(Boolean)).size > 1) reasons.push('Sprachhinweise widersprechen sich.');
    if (row.targetLanguage != null && languageHint(row.targetLanguage) !== 'de') {
        reasons.push('Zielsprache ist unklar oder weicht von Deutsch ab.');
    }

    const original = text(row.original), translation = text(row.de);
    if (!/[\p{L}\p{N}]/u.test(original)) reasons.push('Kein Wortlaut im Transkript erkennbar.');
    if (!/[\p{L}\p{N}]/u.test(translation)) reasons.push('Kein Wortlaut in der Übersetzung erkennbar.');
    else if (/\p{L}/u.test(translation) && !/[\p{L}&&\p{Script_Extensions=Latin}]/v.test(translation)) {
        reasons.push('Übersetzung ohne lateinische Buchstaben. Zielsprache prüfen.');
    }
    if (words(original) && words(original) === words(translation)) reasons.push('Übersetzung entspricht dem Original.');
    if (numbers(original) !== numbers(translation)) reasons.push('Zahlen und Reihenfolge abgleichen.');
    if (row.audit !== 'ok') reasons.push('Modellprüfung der Übersetzung fehlt oder meldet Zweifel.');
    if (row.meaning != null && !['correct', 'unverified'].includes(row.meaning)) {
        reasons.push('Bedeutung der Übersetzung ist strittig.');
    }
    return reasons;
}
