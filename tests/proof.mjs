import assert from 'node:assert/strict';
import {proofread,undoProof} from '../proof.js';
import {formatSrt,buildTranscriptJson} from '../transcript-core.js';
const row=(text,i)=>({id:i+1,start_ms:i*2000,end_ms:i*2000+1900,text_original:text,text_zh_tw:text,needs_review:true});
const script='因為我們練習的不只是剪髮，更是如何用自己的一技之長，為別人帶來一點溫暖。今天有五個人。';
const lines=['因為我們練習的','不只是減法，','更是如何用己的一技之長','為別人帶來一點溫暖','今天有六個人','啊我再講一次','今天沒有五個人'].map(row);
const raw=structuredClone(lines);
assert.equal(proofread(lines,'！'),false);
for(let n=0;n<2;n++){
  proofread(lines,script);
  assert.deepEqual(lines.map(s=>s.proof.kind),['match','fixed','check','match','check','check','check']);
  assert.equal(lines[1].text_zh_tw,'不只是剪髮，');
  assert.match(lines[2].proof.note,/自己/);
  assert.equal(lines[4].text_zh_tw,'今天有六個人');
  assert.equal(lines[6].text_zh_tw,'今天沒有五個人');
}
const out=buildTranscriptJson({segments:lines,duration_ms:14000});
assert.equal(out.segments[1].text_original,'不只是減法，');
assert.equal(out.segments[1].text_zh_tw,'不只是剪髮，');
assert.ok(!JSON.stringify(out).includes('proof'));
assert.ok(formatSrt(lines).includes('00:00:02,000 --> 00:00:03,900\n不只是剪髮，'));
undoProof(lines);assert.deepEqual(lines,raw);
for (const options of [{manual:true},{confidence:0.4},{}]){
  const r={...row('今天練習的是減法',0),...options};
  proofread([r],options.manual||options.confidence?'今天練習的是剪髮':'今天練習的是剪髮。今天練習的是減法');
  assert.equal(r.text_zh_tw,r.text_original);
}
const long=Array.from({length:500},(_,i)=>row('今天先練習如何用自己的專長',i));
console.time('500 句');proofread(long,'今天先練習如何用自己的一技之長。'.repeat(500));console.timeEnd('500 句');
console.log('校稿、回復、時間碼與交接通過');
