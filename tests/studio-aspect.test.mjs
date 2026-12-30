import test from 'node:test';
import assert from 'node:assert/strict';
import { examples as initial } from './studio-dialog-reference.mjs';
import { examples as firstTransfer } from './studio-dialog-transfer.mjs';
import { examples as polarity } from './studio-polarity-reference.mjs';
import { examples as replies } from './studio-reply-reference.mjs';
import { examples as paraphrase } from './studio-paraphrase-reference.mjs';
import { examples as aspect } from './studio-aspect-reference.mjs';
import { examples as transfer } from './studio-aspect-transfer.mjs';
import { contrastWarning } from './studio-polarity-experiment.mjs';
import { aspectWarning } from './studio-embedded-experiment.mjs';
import { languageConcerns } from '../tools/studio-language.mjs';
import { meaningWarnings } from '../tools/studio-meaning.mjs';
import { dialogDraft } from '../tools/studio-dialog.mjs';
import { timeContrast, turnsDraft } from '../tools/studio-turns.mjs';
import { prepareRows } from '../tools/studio-state.mjs';

// Each validator sees only the same proposed text and simulated metadata.
// Count a second warning on an already marked translation just once.
function compare(cases) {
    const results = cases.map(({original,language,de})=>{
        const row = {original,language,de,status:'foreign',audit:'ok'};
        const v1 = languageConcerns(row).length>0 || meaningWarnings(row).length>0;
        return [true,v1,v1||contrastWarning(row),v1||aspectWarning(row),v1||timeContrast(row)];
    });
    const tally = {review:[0,0,0,0,0],clear:[0,0,0,0,0],unknown:[0,0,0,0,0]};
    for (const [i,{expect}] of cases.entries()) {
        results[i].forEach((value,k)=>tally[expect][k]+=Number(value));
    }
    return tally;
}

test('recheck the extra idiom alarm, then score independently frozen paraphrases',()=>{
    const row = {original:"Non, ce n’est pas la peine.",language:'fr',de:'Nein, das kannst du dir sparen.'};
    assert.equal(contrastWarning(row),true);
    assert.equal(timeContrast(row),false);
    assert.deepEqual(compare(replies),{review:[18,7,13,8,8],clear:[18,3,4,3,3],unknown:[2,0,0,0,0]});
    assert.deepEqual(compare(paraphrase),{review:[26,12,18,12,12],clear:[26,13,19,13,13],unknown:[4,1,1,1,1]});
});

test('a repeated short answer is not independent confirmation of transfer',()=>{
    assert.deepEqual(compare(aspect),{review:[36,15,19,25,20],clear:[36,7,11,7,7],unknown:[6,1,1,1,1]});
    assert.deepEqual(compare(transfer),{review:[24,9,10,15,11],clear:[24,12,12,12,12],unknown:[6,2,2,2,2]});
    // Exclude the whole source phrase even when the target differs.
    const normalize = r => r.original.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
    const seen = new Set([initial,firstTransfer,polarity,replies,paraphrase].flat().map(normalize));
    assert.deepEqual(compare(aspect.filter(r=>!seen.has(normalize(r)))),
        {review:[34,15,19,23,18],clear:[34,7,11,7,7],unknown:[6,1,1,1,1]});
    for (const row of aspect) seen.add(normalize(row));
    assert.deepEqual(compare(transfer.filter(r=>!seen.has(normalize(r)))),
        {review:[23,9,10,14,10],clear:[23,12,12,12,12],unknown:[3,1,1,1,1]});
});

test('quantity and repetition defeat the broader temporal comparison',()=>{
    for (const [original,de] of [
        ['La température n’a pas encore dépassé vingt degrés.','Bisher waren es nicht mehr als zwanzig Grad.'],
        ['Ne me donne pas encore plus de travail !','Gib mir nicht mehr Arbeit!'],
    ]) {
        const row = {original,language:'fr',de};
        assert.equal(aspectWarning(row),true);
        assert.equal(timeContrast(row),false);
    }
    const short = {language:'fr',original:'Non, pas encore !',de:'Nein, nicht mehr!'};
    assert.equal(timeContrast(short),true);
    for (const patch of [{sourceLanguage:'de'},{language:'en'},{language:undefined},
        {original:'Pas encore…'},{de:'Nein, noch nicht!'},{de:'Nicht mehr als drei.'}]) {
        assert.equal(timeContrast({...short,...patch}),false);
    }
    // Same subject required. An object pronoun is still outside this rule.
    assert.equal(timeContrast({language:'fr',original:'Il ne dort plus.',de:'Sie schläft noch nicht.'}),false);
    assert.equal(timeContrast({language:'fr',original:'Je ne le vois plus.',de:'Ich sehe ihn noch nicht.'}),false);
});

test('dialog v2 adds reasons only, including for previously held translations',()=>{
    const frames = Array.from({length:10},(_,i)=>({start:i*480,end:(i+1)*480,speech:0.9,music:0.01}));
    for (const {language,original,de} of [...initial,...firstTransfer,...polarity,...replies,...paraphrase,...aspect,...transfer]) {
        const row = {id:1,start:0,end:4800,status:'foreign',audit:'ok',language,original,de};
        const before = dialogDraft([row],frames,4800), after = turnsDraft([row],frames,4800);
        const [{reason:old,...prior}] = before.rows, [{reason,...next}] = after.rows;
        assert.deepEqual(next,prior);
        assert.equal(after.srt,before.srt);
        assert.equal(after.version,'dialog-v2');
        assert.equal(reason!==old,timeContrast(row));
        if (old) assert.ok(reason.startsWith(old));
        assert.ok(prepareRows(after.rows,4800)[0].requiresDecision);
    }
    for (const status of ['unclear','overlap']) {
        const row = {id:1,start:0,end:4800,status,language:'fr',original:'Pas encore.',de:'Nicht mehr.',reason:'Konflikt.'};
        const draft = turnsDraft([row],frames,4800);
        assert.equal(draft.srt,'');
        assert.equal(draft.rows[0].status,status);
        assert.match(draft.rows[0].reason,/^Konflikt\. Zeitbezug/);
    }
});
