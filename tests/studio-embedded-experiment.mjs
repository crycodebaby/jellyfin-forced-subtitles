// Compare possible listening prompts, never generate a subtitle or a verdict.
// The inputs contain neither the hearing reference nor the expected decision.
export function activityRegions(row,frames) {
    const regions = [];
    let cursor = row.start;
    const probability = n => Number.isFinite(n) && n >= 0 && n <= 1;
    for (const f of frames) {
        if (f.end <= row.start || f.start >= row.end) continue;
        const start = Math.max(row.start,f.start), end = Math.min(row.end,f.end);
        if (!Number.isSafeInteger(f.start) || !Number.isSafeInteger(f.end) ||
            start !== cursor || end <= start || f.end-f.start > 960 ||
            !probability(f.speech) || !probability(f.music)) return null;
        cursor = end;
        if (f.speech < 0.42) continue; // existing Studio support threshold
        if (regions.at(-1)?.end === start) regions.at(-1).end = end;
        else regions.push({start,end});
    }
    return cursor === row.end ? regions : null;
}

// A stand-alone reply, greeting or French phrase. Avoid common German
// loanwords on their own and mentions inside labels, lyrics and quotations.
export function frenchTurn(row) {
    if (row.status !== 'german' || typeof row.original !== 'string') return false;
    const text = row.original.normalize('NFKC').toLowerCase().replaceAll('’',"'");
    if (/[♪♫♬"«»„“”[\]()]/u.test(text)) return false;
    return text.split(/[.!?,;:–—\n]+/u).some(part => {
        const phrase = part.trim().replace(/\s+/gu,' ');
        return /^(?:oui|non|bonjour|bonsoir|salut|d'accord|au revoir|ça va|bien sûr|pas maintenant|pas ici|moi aussi|s'il (?:te|vous) plaît|merci beaucoup)$/u.test(phrase) ||
            /^(?:je (?:suis|veux|ne|vais)|tu (?:es|vas|peux)|il (?:est|faut)|nous (?:sommes|avons)|vous (?:êtes|avez)|c'est|j'ai|qu'est-ce que) /u.test(phrase);
    });
}

// Try a narrower contradiction: “not yet” vs “no longer” in one phrase.
// Matching counts of negative words alone miss this inversion.
export function aspectWarning({language,original,de}) {
    if (language !== 'fr') return false;
    const clause = text => text.normalize('NFKC').toLowerCase().trim().replace(/[.!?]+$/u,'')
        .replace(/^(?:oui|non|ja|nein)[,.!]\s*/u,'').replaceAll('’',"'");
    const fr=clause(original), target=clause(de);
    if (/[.!?,;:…]|\b(?:et|ou|mais|und|oder|aber)\b/u.test(fr+' '+target)) return false;
    const yet = /\bpas encore\b/u.test(fr), still = /\bnoch nicht\b/u.test(target);
    const ended = /\b(?:ne |n')\p{L}+ plus(?: |$)/u.test(fr);
    const over = /\bnicht mehr\b/u.test(target);
    return yet !== ended && still !== over && yet !== still;
}
