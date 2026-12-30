import test from 'node:test';
import assert from 'node:assert/strict';
import { studioDraft, guardProposal } from '../tools/studio-audio.mjs';

const cue = { id:1, start:0, end:9600, original:'Oui', de:'Ja', language:'fr', status:'foreign', audit:'ok',
    wordConfidence:0.85, speechConfirmed:true };
const pulse = () => Array.from({length:20}, (_,i) => ({
    start:i*480, end:i*480+480, speech:i >= 10 ? 0.96:0.01, music:0.02,
    levels:Array(24).fill(i >= 10 ? 0.09 : 0.002),
}));

test('onset requires voice plus level contrast and stays a reviewable suggestion with original start', () => {
    const input = Object.freeze(cue);
    const draft = studioDraft([input], pulse(), 10000);
    assert.equal(draft.rows[0].start,4800);
    assert.equal(draft.rows[0].detectedStart,0);
    assert.equal(draft.rows[0].end,9600);
    assert.equal(draft.rows[0].status,'foreign');
    assert.match(draft.rows[0].reason,/gegenhören/);
    assert.match(draft.srt,/00:00:04,800 --> 00:00:09,600/);
    for (const change of [
        frames => frames.forEach(f => f.levels.fill(0.002)),
        frames => frames[0].levels.fill(0.15),
        frames => frames.forEach(f => f.levels.fill(0)),
        frames => frames[6].levels.fill(0.5),
        frames => frames[6].levels.fill(NaN),
    ]) {
        const frames = pulse();
        change(frames);
        const row = guardProposal(cue, {frames});
        assert.equal(row.status,'unclear');
        assert.equal(row.start,0);
    }
    for (const patch of [{speechConfirmed:false},{wordConfidence:0.4},{conflict:true},{mixedAudio:true}]) {
        assert.equal(guardProposal({...cue,...patch},{frames:pulse()}).status,'unclear');
    }
});

test('a brief spike does not set timing and an earlier isolated effect cannot hide sustained speech', () => {
    const isolated = pulse();
    isolated.forEach(f => f.levels.fill(0.002));
    isolated[10].levels.fill(0.5, 0, 3);
    assert.equal(guardProposal(cue,{frames:isolated}).status,'unclear');
    const early = pulse();
    early[1].levels.fill(0.5, 0, 8);
    assert.equal(guardProposal(cue,{frames:early}).start,4800);
    early.forEach(f => { f.speech=0.01; });
    const noise = guardProposal(cue,{frames:early});
    assert.equal(noise.status,'unclear');
    assert.equal(noise.start,0);
});

test('one millisecond of neighbouring speech is no proof, even for short answers', () => {
    const frames = pulse();
    frames.forEach((f,i) => { f.speech = i === 0 ? 0.98 : 0.01; });
    for (const end of [679, 2200, 4300]) {
        const held = guardProposal({...cue, start:479, end}, {frames});
        assert.equal(held.status,'unclear');
    }
    assert.equal(guardProposal({...cue,start:400,end:480},{frames}).status,'foreign');
});

test('a late onset never jumps across another voice', () => {
    const rows = [cue, {...cue,id:2,start:1200,end:3200,status:'overlap'}];
    const draft = studioDraft(rows,pulse(),10000);
    assert.equal(draft.rows.length,2);
    assert.equal(draft.rows[0].status,'unclear');
    assert.equal(draft.srt,'');
});

test('reading extension stops at the German response and overlapping speech remains open', () => {
    const word = {...cue, start:4900, end:5100};
    const german = {...cue, id:2, start:5350, end:7000, language:'de',status:'german',de:''};
    const exact = studioDraft([word,german],pulse(),10000);
    assert.match(exact.srt,/00:00:04,900 --> 00:00:05,350/);
    assert.equal(exact.rows[0].end,5100);
    const overlap = studioDraft([word,{...german,start:5099}],pulse(),10000);
    assert.equal(overlap.srt,'');
    assert.equal(overlap.rows[0].status,'unclear');
    assert.equal(overlap.rows[1].status,'german');
    const before = studioDraft([{...german,start:4700},word],pulse(),10000);
    assert.equal(before.srt,'');
    for (const [start,end] of [[5099,6000],[4880,5500]]) {
        const uncertain = {...german, start, end, status:'unclear'};
        const rows = [word,uncertain].sort((a,b) => a.start-b.start);
        assert.equal(studioDraft(rows,pulse(),10000).srt,'');
    }
});
