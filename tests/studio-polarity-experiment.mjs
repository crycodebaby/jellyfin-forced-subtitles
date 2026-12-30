// Contrast an answer and its explanation, or clauses with matching
// connectors. Never infer an approval from the absence of a contradiction.
const clean = line => line.normalize('NFKC').toLowerCase().replaceAll('’',"'").trim();
const first = /^(oui|non|si|ja|nein|doch)(?:\s*[,.;!?]\s*|\s+)(.+)$/u;
const connectors = [
    [/\bmais\b/u, /\b(?:aber|doch|sondern)\b/u],
    [/\bet\b/u, /\bund\b/u],
    [/[.!?;]+/u, /[.!?;]+/u],
    [/,/u, /,/u],
];
const words = text => text.match(/[\p{L}\p{M}]+/gu) ?? [];
function french(fr) {
    return fr.some((w,i) => /^(non|rien|jamais|aucune?)$/.test(w) ||
        (w === 'pas' && !/^(un|deux|le|les|chaque|ses|mes|tes)$/.test(fr[i-1])) ||
        (w === 'personne' && !/^(une|la|cette)$/.test(fr[i-1]))) ||
        (fr.includes('plus') && fr.some(t=>t==='ne' || t==='n'));
}
const german = de => de.some(w=>/^(nein|nicht|nichts|nie|niemals|niemand(?:en|em)?|kein(?:e|en|em|er|es)?)$/.test(w));

function conflict(src,dst) {
    const fr=words(src), de=words(dst);
    if (!fr.length || !de.length) return false;
    if (/\b(?:pas mal|pas de problème|pourquoi pas|n est ce pas)\b/u.test(fr.join(' '))) return false;
    return french(fr)!==german(de);
}
export function contrastWarning(row, {conservative=false}={}) {
    if (!/^(fr|fra|fre)(-|$)/i.test(row.sourceLanguage || row.language) ||
        typeof row.original !== 'string' || typeof row.de !== 'string') return false;
    const source=clean(row.original), target=clean(row.de);
    if (!source || !target || /\.\.\.|…/u.test(source+target)) return false;
    const a=source.match(first), b=target.match(first);
    if (conservative && (a || b)) return replyWarning(row);
    if (a && b && ['oui','non','si'].includes(a[1]) && ['ja','nein','doch'].includes(b[1])) {
        return (a[1]==='non') !== (b[1]==='nein') || conflict(a[2],b[2]);
    }
    for (const [left,right] of connectors) {
        const fr=source.split(left).filter(part=>words(part).length);
        const de=target.split(right).filter(part=>words(part).length);
        if (fr.length>1 && fr.length===de.length) {
            if (conservative) {
                // Reordering complete phrases can reverse the pattern of
                // negations. Count only differences in negative clauses.
                const count = (list,predicate)=>list.filter(s=>predicate(words(s))).length;
                if (count(fr,french) === count(de,german)) return false;
            }
            return fr.some((part,i)=>conflict(part,de[i]));
        }
    }
    return false;
}

// High-specificity alternative. Restrict the comparison to an explicitly
// separated response and parallel elliptical place/time expressions. An
// affirmative verb can paraphrase a negation, so skip full sentences here.
const reply = /^(oui|non|si|ja|nein|doch)\s*[,.;!?]+\s*(.+)$/u;
const anchors = new Map([
    ['ici','hier'],['maintenant','jetzt'],['demain','morgen'],["aujourd'hui",'heute'],
    ['hier','gestern'],['ce soir','heute abend'],['là-bas','dort'],['chez moi','bei mir'],
    ['seul','allein'],['moi','ich'],['toi','du'],['nous','wir']
]);
export function replyWarning(row) {
    if (!/^(fr|fra|fre)(-|$)/i.test(row.sourceLanguage || row.language) ||
        typeof row.original !== 'string' || typeof row.de !== 'string') return false;
    const a=clean(row.original).match(reply), b=clean(row.de).match(reply);
    if (!a || !b || !['oui','non','si'].includes(a[1]) || !['ja','nein','doch'].includes(b[1])) return false;
    if ((a[1]==='non') !== (b[1]==='nein')) return true;
    const phrase = s => s.replace(/[.!?]+$/u,'').trim();
    const fr = phrase(a[2]), de = phrase(b[2]);
    const counterpart = anchors.get(fr.replace(/^pas /u,''));
    return counterpart === de.replace(/^nicht /u,'') && fr.startsWith('pas ') !== de.startsWith('nicht ');
}
