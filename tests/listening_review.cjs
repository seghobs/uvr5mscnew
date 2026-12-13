const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ts=require('../frontend/node_modules/typescript');
const context={exports:{},require};vm.createContext(context);
vm.runInContext(ts.transpile(fs.readFileSync('frontend/src/lib/listening-review.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),context);
const {listeningQueue,reviewSnapshot,approveListeningReview}=context.exports;
const w=(word,start,end,extra={})=>({word,start,end,needs_review:true,timing_source:'ctc',...extra});
const rows=[{id:'a',text:'BIR MENE',start:1,end:3,words:[w('BIR',1,1.3),w('MENE',1.4,2)]},
 {id:'b',text:'SON',start:4,end:5,locked:true,words:[w('SON',4,5)]}];
const before=JSON.stringify(rows),snapshot=reviewSnapshot(rows);
assert.equal(listeningQueue(rows).length,2,'locked words excluded');
let next=approveListeningReview(rows,snapshot,{row:0,word:0},1.05,1.3,6);
assert.equal(JSON.stringify(rows),before,'input and undo snapshot untouched');
assert.equal(next[0].words[0].timing_source,'manual');assert.equal(next[0].words[0].needs_review,false);
assert.equal(next[0].locked,false,'one word must not lock unreviewed words');
assert.equal(listeningQueue(next).length,1);
assert.throws(()=>approveListeningReview(next,snapshot,{row:0,word:1},1.4,2,6),/değişti/,'stale approval rejected');
next=approveListeningReview(next,reviewSnapshot(next),{row:0,word:1},1.4,2.1,6);
assert.equal(next[0].locked,true,'row locks only after every word is manually approved');
assert.equal(listeningQueue(next).length,0);
assert.throws(()=>approveListeningReview(rows,snapshot,{row:1,word:0},4,5,6),/kilitli/);
for(const [a,b] of [[1,1.5],[NaN,1.2],[1,Infinity],[-1,.2],[1,7],[2,1]]){
 assert.throws(()=>approveListeningReview(rows,snapshot,{row:0,word:0},a,b,6),'invalid or overlapping interval must not approve');
}
const missing=structuredClone(rows);missing[0].words[0]=w('BIR',0,0,{timing_source:'estimated'});
assert.equal(listeningQueue(missing).length,2);
const repaired=approveListeningReview(missing,reviewSnapshot(missing),{row:0,word:0},1,1.2,6);
assert.equal(repaired[0].words[0].end,1.2,'missing word requires explicit measured user boundaries');
const mapped=structuredClone(rows);Object.assign(mapped[0].words[0],{syllables:[{}],syllable_reference:{},timing_parts:[{}],timing_parts_reference:{},alignment_audit:{},timing_reference:{}});
const changed=approveListeningReview(mapped,reviewSnapshot(mapped),{row:0,word:0},1.01,1.3,6);
for(const key of ['syllables','syllable_reference','timing_parts','timing_parts_reference','alignment_audit','timing_reference'])assert.equal(key in changed[0].words[0],false);
assert.equal(changed[1],mapped[1],'other locked rows unchanged');
const mismatch=structuredClone(rows);mismatch[0].text='FARKLI SOZ';
assert.throws(()=>approveListeningReview(mismatch,reviewSnapshot(mismatch),{row:0,word:0},1,1.2,6),/uyuşmuyor/);
const outside=structuredClone(rows);outside[0].end=1.8;outside[0].words.forEach(w=>w.needs_review=false);
assert.equal(listeningQueue(outside).length,1,'word outside row must enter review even without a confidence flag');
console.log('PASS listening review: stale snapshots, manual protection, row locks, overlap/missing words, stale maps and immutable edits');
