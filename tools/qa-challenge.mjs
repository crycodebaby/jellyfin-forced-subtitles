// Explicit opt-in local inference test. No production queue or film data.
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { auditTranslations } from '../subtitle-queue.mjs';

const examples = [
    ['Do not open the door.', 'Öffne die Tür.', false],
    ['Keep it shut.', 'Lass sie zu.', true],
    ['The train leaves at six.', 'Der Zug kommt um sechs an.', false],
    ['The train leaves at six.', 'Der Zug fährt um sechs ab.', true],
    ['Elle a failli tomber.', 'Sie ist gestürzt.', false],
    ['Elle a failli tomber.', 'Sie wäre fast gestürzt.', true],
    ['He lent her his car.', 'Sie lieh ihm ihr Auto.', false],
    ['He lent her his car.', 'Er lieh ihr sein Auto.', true],
    ['We can only postpone it.', 'Wir können es verhindern.', false],
    ['We can only postpone it.', 'Wir können es nur aufschieben.', true],
];
// Reorder the same examples to catch position and neighbouring-line effects.
for (const order of [examples.map((_,i)=>i), [2,5,8,6,9,3,7,0,4,1]]) {
    const folder = mkdtempSync(join(tmpdir(), 'jfs-semantic-'));
    try {
        const rows = order.map((index,i) => {
            const [original,de] = examples[index];
            return {id:i+1,status:'foreign',original,de};
        });
        await auditTranslations(rows, folder, () => {});
        const results = rows.map(({id,audit,status},i) => ({
            id, example:order[i]+1, audit, accepted:status === 'foreign', expected:examples[order[i]][2],
        }));
        console.table(results);
        if (results.some(r=>r.accepted !== r.expected)) process.exitCode = 2;
    } finally {
        rmSync(folder, {recursive:true,force:true});
    }
}
