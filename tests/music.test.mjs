import { test } from 'node:test';
import { uncoveredMusic } from '../subtitle-queue.mjs';
import assert from 'node:assert/strict';
import { acousticEvidence, assembleReview, makeDraft } from '../subtitle-queue.mjs';
const speech = {start:0,end:1600,run:'a',language:'en',original:'Get out!'};
const row = {status:'foreign',de:'Raus!'};
test('a short lyric between music windows is held but nearby dialogue remains eligible', () => {
    const music = start => ({...speech,start,end:start+2000,status:'music',musicOnly:true});
    const line = start => ({...speech,...row,start,end:start+3000});
    const rap = line(2000), after = line(11000);
    assert.equal(makeDraft([music(0),rap,music(7000),after]).length,1);
    assert.equal(rap.status,'unclear');
    assert.equal(rap.de,row.de);
    assert.equal(after.status,'foreign');
});
test('explicit lyrics and music never become a dialogue draft', () => {
    for (const original of ['♪ Some lyrics ♪','♫ ♫','[upbeat music playing]','(singing) Some words',
        '[Singing in French]', '[Música de fondo]', '[instrumental]', 'МУЗЫКАЛЬНАЯ ЗАСТАВКА','(音楽)']) {
        const music = assembleReview({...speech, original}, row);
        assert.equal(music.status,'music',original);
        assert.equal(music.de,'');
        assert.equal(makeDraft([music]).length,0);
    }
});
test('stage directions are not contradictory dialogue', () => {
    for (const original of ['[Musik]','♪ Musik ♪','[Applaus]','[Stille]']) {
        const event = assembleReview({...speech,run:'b',language:'de',original},{status:'german',de:''});
        assert.equal(makeDraft([event,assembleReview(speech,row)]).length,1);
    }
    for (const original of ['[music] Get out!','No music!','Silence!','Please stop the music!',
        '[Singing in background] Get out!', '[Gesang im Hintergrund] Raus hier!', '♪ music ♪ Get out! ♪ music ♪'])
        assert.equal(assembleReview({...speech,original},row).status,'foreign');
    assert.equal(assembleReview(speech,{...row,sourceLanguage:'zxx'}).status,'unclear');
});
test('speech within music protects the spoken part and no evidence never implies music', () => {
    const frames = Array.from({length:32},(_,i)=>({ms:(i+1)*480,speech:0.01,music:0.9}));
    assert.deepEqual(acousticEvidence([],0,16000),{});
    assert.equal(acousticEvidence(frames,0,16000).musicOnly,true);
    frames[10].speech=0.9;
    assert.deepEqual(acousticEvidence(frames,0,16000),{speechFrom:4800,speechTo:5760});
    assert.deepEqual(acousticEvidence(frames,5000,6500),{});
});

test('musical gaps respect absolute core times, speech and noisy transitions', () => {
    const frames = Array.from({length:32},(_,i)=>({ms:20000+(i+1)*480,speech:0.01,music:0.9}));
    const spoken = [{start:27680,end:36000}];
    assert.deepEqual(uncoveredMusic(frames,20000,36000,spoken),[{start:20000,end:27680}]);
    assert.deepEqual(uncoveredMusic(frames,20000,36000,[...spoken,{start:18000,end:26000}]),[]);
    for (const f of frames.slice(4,12)) f.music = 0.05;
    assert.deepEqual(uncoveredMusic(frames,20000,36000,spoken),[{start:20000,end:27680}]);
    for (const f of frames.slice(12,16)) f.music = 0.05;
    assert.deepEqual(uncoveredMusic(frames,20000,36000,spoken),[]);
    for (const f of frames) f.music=0.9;
    frames[4].speech=0.28;
    assert.deepEqual(uncoveredMusic(frames,20000,36000,spoken),[]);
    assert.deepEqual(uncoveredMusic([],20000,36000,spoken),[]);
});

test('uncertain speech and conflicting short windows preserve alternative readings for review', () => {
    const frames = Array.from({length:6}, (_,i)=>({ms:(i+1)*480,speech:i===2?0.41:0,music:0.92}));
    for (const evidence of [acousticEvidence(frames,0,3200), {conflict:true}]) {
        const review = assembleReview({...speech,...evidence},row);
        assert.equal(review.status,'unclear');
        assert.equal(review.de,row.de);
        assert.equal(makeDraft([review]).length,0);
    }
});
