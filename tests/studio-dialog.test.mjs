import test from 'node:test';
import assert from 'node:assert/strict';
import { examples as development } from './studio-dialog-reference.mjs';
import { examples as transfer } from './studio-dialog-transfer.mjs';
import { languageConcerns } from '../tools/studio-language.mjs';
import { studioDraft } from '../tools/studio-audio.mjs';
import { meaningWarnings } from '../tools/studio-meaning.mjs';
import { dialogDraft } from '../tools/studio-dialog.mjs';
import { dialogInventory, listeningGaps } from '../tools/studio-dialog-report.mjs';

const voice = {id:1,start:0,end:9600,status:'foreign',language:'fr',original:'Oui',de:'Ja',audit:'ok',
    speechConfirmed:true,wordConfidence:0.91};
const frames = Array.from({length:20},(_,i)=>({start:i*480,end:(i+1)*480,
    speech:i<10 ? 0.01 : 0.96,music:0.02,levels:Array(24).fill(i<10?0.002:0.09)}));

function evaluate(pairs) {
    // Separate projections. Neither the annotation nor the pair ID enters
    // either validator. Both receive the same simulated positive audit.
    const scores = pairs.map(({original,language,de})=>{
        const row = {original,language,de,status:'foreign',audit:'ok'};
        const old = languageConcerns(row).length>0;
        return {old,next:old || meaningWarnings(row).length>0};
    });
    const tally = {review:[0,0,0],clear:[0,0,0],unknown:[0,0,0]};
    for (const [i,{expect}] of pairs.entries()) {
        const c = tally[expect];
        c[0]++; c[1]+=Number(scores[i].old); c[2]+=Number(scores[i].next);
    }
    return tally;
}

test('52 development pairs and 52 untouched transfer pairs count true and unnecessary warnings separately',()=>{
    assert.deepEqual(evaluate(development),{review:[27,11,26],clear:[20,2,4],unknown:[5,3,3]});
    assert.deepEqual(evaluate(transfer),{review:[24,2,11],clear:[24,2,3],unknown:[4,0,0]});
});

test('semantic warnings survive a positive audit, with no silent change of text, status, times or approval',()=>{
    const wrong = {...voice,start:4900,end:5100,de:'Nein'};
    for (const status of ['foreign','unclear','overlap']) {
        const input = Object.freeze({...wrong,status});
        const draft = dialogDraft([input],frames,9600);
        const row = draft.rows[0];
        assert.match(row.reason,/Verneinung/);
        assert.equal(row.status,status);
        assert.equal(row.de,input.de);
        assert.equal(row.meaning,undefined);
        assert.equal(row.end-row.start,200);
        assert.equal(draft.srt,studioDraft([input],frames,9600).srt);
    }
    for (const de of ['Ja','Ja!']) assert.deepEqual(meaningWarnings({...voice,de}),[]);
    assert.deepEqual(meaningWarnings({...wrong,language:'it'}),[]);
});

test('a series of proposed starts cannot reorder the original voices or jump onto a held neighbour',()=>{
    const middle = {...voice,id:2,start:1200};
    const held = {...voice,id:3,start:1900,end:2400,status:'unclear'};
    const input = [voice,middle,held].map(row=>Object.freeze({...row}));
    assert.deepEqual(studioDraft(input,frames,9600).rows.map(r=>r.start),[4800,1200,1900]);
    const fixed = dialogDraft(input,frames,9600);
    assert.deepEqual(fixed.rows.map(r=>r.start),[0,1200,1900]);
    assert.deepEqual(fixed.rows.map(r=>r.status),['unclear','unclear','unclear']);
    assert.equal(fixed.srt,'');
    assert.equal(fixed.rows[0].voice.onsetMs,4800);
    assert.ok(fixed.rows.every(r=>r.detectedStart===undefined));
    const exact = [voice,{...held,start:4800,end:9000}];
    assert.notEqual(studioDraft(exact,frames,9600).srt,'');
    assert.equal(dialogDraft(exact,frames,9600).srt,'');
    const previous = dialogDraft([{...held,start:0,end:9000},{...voice,start:30}],frames,9600);
    assert.match(previous.rows[1].reason,/frühere Stimme/);
    const isolated = dialogDraft([voice],frames,9600);
    assert.equal(isolated.rows[0].start,4800);
    assert.equal(isolated.rows[0].detectedStart,0);
    assert.equal(isolated.srt,studioDraft([voice],frames,9600).srt);
});

test('a music-only neighbour is not a second speaker, including at a tied start',()=>{
    const music = {...voice,id:2,musicOnly:true,status:'music',end:3200,de:''};
    for (const input of [[music,voice],[voice,{...music,start:4800,end:7000}],
        [{...music,end:9000},{...voice,start:30}]]) {
        const draft = dialogDraft(input,frames,9600);
        const answer = draft.rows.find(r=>r.id===1);
        assert.equal(answer.status,'foreign');
        assert.doesNotMatch(answer.reason,/Stimme/);
        assert.equal(draft.srt,studioDraft(input,frames,9600).srt);
    }
});

test('opposing window hints require review without erasing a short answer',()=>{
    const word = {...voice,start:4900,end:5100};
    const second = {...voice,id:2,status:'unclear',autoLanguage:'de',languageRetry:true,end:6500};
    for (const start of [4900,5050,5099,5100]) {
        const input = [word,{...second,start}];
        const draft = dialogDraft(input,frames,9600);
        assert.equal(draft.srt,studioDraft(input,frames,9600).srt);
        assert.equal(/Überlagerung/.test(draft.rows[0].reason),start<5100);
    }
    const de = {...word,status:'german',language:'de',sourceLanguage:'de',autoLanguage:'fr',languageRetry:true,de:''};
    const draft = dialogDraft([de],frames,9600);
    assert.match(draft.rows[0].reason,/Sprachhinweis/);
    assert.equal(draft.srt,'');
    assert.equal(dialogDraft([{...de,autoLanguage:'de'}],frames,9600).rows[0].reason,undefined);
});

test('chronological gaps include tails, unmeasured audio, overlap and partial cells with no double counting',()=>{
    const rows = [{...voice,id:1,start:200,end:600},{...voice,id:2,start:500,end:900},{...voice,id:3,start:1100,end:1200}];
    const cells = [{start:100,end:500,speech:0.95},{start:500,end:980,speech:0.9},{start:980,end:1100,speech:0.5}];
    assert.deepEqual(listeningGaps(rows,cells,1400),[
        {start:0,end:200,hints:[{start:100,end:200}],speechHintMs:100,unmeasuredMs:100},
        {start:900,end:1100,hints:[{start:900,end:1100}],speechHintMs:200,unmeasuredMs:0},
        {start:1200,end:1400,hints:[],speechHintMs:0,unmeasuredMs:200},
    ]);
    assert.deepEqual(listeningGaps([],[],1000),[{start:0,end:1000,hints:[],speechHintMs:0,unmeasuredMs:1000}]);
    assert.deepEqual(listeningGaps([voice],frames,9600),[]);
    assert.throws(()=>listeningGaps(rows,[cells[0],cells[0]],1400));
    assert.throws(()=>listeningGaps(rows,[{...cells[0],speech:NaN}],1400));
    assert.throws(()=>listeningGaps(rows,frames,1200));
});

test('the inventory separates changed status, language hint, nonempty translations, and true shifts',()=>{
    const input = [voice,{...voice,id:2,status:'unclear',start:4800,end:9000},
        {...voice,id:3,status:'music',language:'de',start:9100,de:''}];
    const {rows} = dialogDraft(input,frames,9600);
    const counts = dialogInventory(input,rows,frames,9600);
    assert.deepEqual(counts.french,{total:2,directBoth:0,newHold:1,notDirectEither:1});
    assert.equal(counts.all.total,3);
    assert.equal(counts.translated.total,2);
    assert.equal(counts.shifted,0);
    assert.equal(counts.gaps,0);
    assert.throws(()=>dialogInventory(input,rows.slice(1),frames,9600));
    assert.throws(()=>dialogInventory(input,[rows[0],{...rows[1],status:'foreign'},rows[2]],frames,9600));
    assert.equal(JSON.stringify(counts).includes('Oui'),false);
});

test('quantity, duration, direction and noun contrasts avoid blanket polarity or direction warnings',()=>{
    for (const [original,de,warning] of [
        ['Une minute','Zwei Minuten',true],['Deux heures','Eine Stunde',true],
        ['Un jour','Ein Tag',false],['Un pas.','Ein Schritt.',false],
        ['Pas maintenant.','Jetzt!',true],['Une personne.','Eine Person.',false],
        ['À gauche puis à droite','Links, dann rechts',false],
        ['À gauche puis à droite','Rechts, dann links',true],
    ]) assert.equal(meaningWarnings({...voice,original,de}).length>0,warning);
});

test('inventory fences altered language, status and timestamps and reports the net union of shifted starts',()=>{
    const {rows} = dialogDraft([voice],frames,9600);
    const counts = dialogInventory([voice],rows,frames,9600);
    assert.equal(counts.workerGapMs,0);
    assert.equal(counts.shiftedGapMs,4800);
    for (const patch of [{sourceLanguage:'de'},{audit:'uncertain'},{status:'bogus'},{status:'german'},{start:3000},
        {detectedStart:1},{voice:null}]) {
        assert.throws(()=>dialogInventory([voice],[{...rows[0],...patch}],frames,9600));
    }
    assert.throws(()=>dialogInventory([{...voice,start:150}],[voice],frames,9600));
});
