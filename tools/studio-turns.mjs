import { dialogDraft } from './studio-dialog.mjs';

export const turnsVersion = 'dialog-v2';

// An isolated token can be a German loanword, title or a name. Look for
// multi-word French turns only. “Tu es” also starts a German imperative.
export function phraseTurn(original) {
    if (typeof original !== 'string') return false;
    const text = original.normalize('NFKC').toLowerCase().replaceAll('’',"'");
    if (/[♪♫♬"«»„“”[\]():]/u.test(text)) return false;
    return text.split(/[.!?,;–—\n]+|\s+-\s+/u).some(part => {
        const phrase = part.trim().replace(/\s+/gu,' ');
        return /^(?:au revoir|ça va|bien sûr|pas maintenant|pas ici|moi aussi|s'il (?:te|vous) plaît|merci beaucoup)$/u.test(phrase) ||
            /^(?:je (?:suis|veux|ne|vais)|tu (?:vas|peux)|il (?:est|faut)|nous (?:sommes|avons)|vous (?:êtes|avez)|c'est|j'ai|qu'est-ce que) \p{L}/u.test(phrase);
    });
}

// Derive a filter from the current public rows. Never add keys to a bound
// row or include a manually excluded, pending or already included line.
export function switchCandidates(rows) {
    return rows.filter(r => r.requiresDecision === false && r.reviewed && !r.include &&
        !r.flagged && phraseTurn(r.original)).map(r=>r.id);
}

// Compare short, parallel assertions. No matching across clauses or extra
// complements: an apparent negation can express repetition or a quantity.
const subjects = new Map([
    ['je','ich'], ['tu','du'], ['il','er'], ['elle','sie'],
    ['nous','wir'], ['vous','sie'], ['ils','sie'], ['elles','sie'],
]);
function statement(text,answer) {
    return text.normalize('NFKC').toLowerCase().replaceAll('’',"'").trim()
        .replace(/\s+/gu,' ').replace(/[.!?]$/u,'').replace(answer,'').trim();
}

export function timeContrast({language,sourceLanguage,original,de}) {
    if (!/^(?:fr|fre|fra)(?:-|$)/i.test(sourceLanguage || language) ||
        typeof original !== 'string' || typeof de !== 'string') return false;
    const fr = statement(original,/^non ?[,!.] ?/u);
    const target = statement(de,/^nein ?[,!.] ?/u);
    if (fr === 'pas encore' || fr === 'plus maintenant') {
        return target === (fr === 'pas encore' ? 'nicht mehr' : 'noch nicht');
    }
    const a = /^(\p{L}+) (?:ne |n')\p{L}+ (pas encore|plus)$/u.exec(fr);
    const b = /^(\p{L}+) \p{L}+ (noch nicht|nicht mehr)$/u.exec(target);
    return !!a && !!b && subjects.get(a[1]) === b[1] && (a[2] === 'pas encore') !== (b[2] === 'noch nicht');
}

export function turnsDraft(input, frames, durationMs) {
    const draft = dialogDraft(input,frames,durationMs);
    for (const [i,row] of draft.rows.entries()) {
        if (!['foreign','unclear','overlap'].includes(input[i].status) || !timeContrast(input[i])) continue;
        const note = 'Zeitbezug im Entwurf prüfen. „Noch nicht“ und „nicht mehr“ können vertauscht sein.';
        row.reason = row.reason ? row.reason + ' ' + note : note;
    }
    return {...draft,version:turnsVersion};
}
