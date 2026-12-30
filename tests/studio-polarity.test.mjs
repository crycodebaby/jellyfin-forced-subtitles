// Separate experiment. Failed candidates must not become live rules merely
// because they improve a single curated sample.
import test from 'node:test';
import assert from 'node:assert/strict';
import { examples } from './studio-polarity-reference.mjs';
import { examples as replies } from './studio-reply-reference.mjs';
import { languageConcerns } from '../tools/studio-language.mjs';
import { meaningWarnings } from '../tools/studio-meaning.mjs';
import { contrastWarning, replyWarning } from './studio-polarity-experiment.mjs';

const limited = row => contrastWarning(row,{conservative:true});
function score({original,language,de}) {
    const row = {original,language,de,status:'foreign',audit:'ok'};
    const base = languageConcerns(row).length + meaningWarnings(row).length > 0;
    return [base, base || contrastWarning(row), base || limited(row), base || replyWarning(row)];
}
function compare(pairs) {
    const tally = {clear:[0,0,0,0],review:[0,0,0,0],unknown:[0,0,0,0]};
    for (const {original,language,de,expect} of pairs) {
        const flags = score({original,language,de});
        flags.forEach((v,i)=>{tally[expect][i]+=Number(v);});
    }
    return tally;
}

test('frozen polarity pairs give different coverage for full, count-based and answer-only checks',()=>{
    assert.deepEqual(compare(examples),{clear:[5,5,5,5],review:[8,21,15,8],unknown:[1,1,1,1]});
});

test('reply transfer rejects a broader rule with false alarms and narrower rules without any gain',()=>{
    assert.deepEqual(compare(replies),{clear:[3,4,3,3],review:[7,13,7,7],unknown:[0,0,0,0]});
});

test('the same negation pattern can be a valid reordering or a critical semantic error',()=>{
    const a = {language:'fr',original:'Ne pars pas ! Attends.'};
    const correct = score({...a,de:'Warte! Geh nicht!'});
    const wrong = score({...a,de:'Geh! Warte nicht!'});
    assert.deepEqual(correct,[false,true,false,false]);
    assert.deepEqual(correct,wrong);
    const b = {language:'fr',original:'Non, je ne pars pas.'};
    assert.deepEqual(score({...b,de:'Nein, ich bleibe.'}),score({...b,de:'Nein, ich gehe.'}));
});

test('a bare reply and a second short negation can be checked without treating a subordinate clause as a reply',()=>{
    for (const [original,de,expected] of [
        ['Non, pas ici.','Nein, hier.',true],
        ['Non, pas ici.','Nein, nicht hier.',false],
        ['Non, ici.','Nein, nicht hier.',true],
        ['Oui, ne tire pas !','Nein, schieß nicht!',true],
        ['Si tu peux, viens.','Wenn du kannst, komm.',false],
        ['Non, je ne pars pas.','Nein, ich bleibe.',false],
    ]) assert.equal(replyWarning({original,de,language:'fr'}),expected);
    assert.equal(replyWarning({original:'Non, pas ici.',de:'Nein, hier.',language:'it'}),false);
});

test('counting negated clauses would add unnecessary warnings on correct paraphrases',()=>{
    for (const [original,de] of [
        ['Il est absent. Je ne le vois pas.','Er ist nicht da. Ich sehe ihn nicht.'],
        ['Je ne pars pas. Il ne vient pas.','Ich bleibe. Er kommt nicht.'],
    ]) assert.deepEqual(score({original,de,language:'fr'}),[false,true,true,false]);
});
