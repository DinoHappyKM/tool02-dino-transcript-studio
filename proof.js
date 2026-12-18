// 原稿只提供文字依據。永不新增、移除或移動字幕段。
const clean = s => s.replace(/[\s\p{P}]/gu, '');
const terms = [
  ['減法','剪髮'], ['剪法','剪髮'], ['剪發','剪髮'], ['理發','理髮'],
  ['美發','美髮'], ['染發','染髮'], ['燙發','燙髮'], ['頭發','頭髮'],
  ['護發','護髮'], ['髮形師','髮型師'], ['發型師','髮型師'],
  ['一技之常','一技之長'], ['一記之長','一技之長'], ['義減','義剪'],
   ['設計獅','設計師'], ['義簡','義剪'], ['發質','髮質'], ['捲發','捲髮'],
  ['在接再厲','再接再厲'], ['在接在厲','再接再厲']
];

// Find a nearby passage even if a word is missing. Suggestions only.
function nearby(s, ref, pairs) {
  if (s.length < 4 || s.length > 180) return '';
  const votes = new Map();
  for (let i=0;i<s.length-1;i++) {
    for (const p of pairs.get(s.slice(i,i+2)) || []) {
      const start = Math.max(0,p-i);
      votes.set(start,(votes.get(start)||0)+1);
    }
  }
  const limit = Math.min(6,Math.floor(s.length*.34));
  let best = limit+1, result = '';
  for (const [pos] of [...votes].sort((a,b)=>b[1]-a[1]).slice(0,3)) {
    const window = ref.slice(Math.max(0,pos-limit),pos+s.length+limit);
    let row = new Uint16Array(window.length+1);
    let starts = row.map((_,i)=>i);
    for (let i=1;i<=s.length;i++) {
      const next = new Uint16Array(row.length), from = new Uint16Array(row.length);
      next[0]=i;
      for(let j=1;j<row.length;j++) {
        const sub=row[j-1]+(s[i-1]===window[j-1]?0:1);
        const cost=next[j]=Math.min(sub,row[j]+1,next[j-1]+1);
        from[j]=cost===sub?starts[j-1]:cost===row[j]+1?starts[j]:from[j-1];
      }
      row=next; starts=from;
    }
    for(let j=1;j<row.length;j++) if(row[j]<best) {
      best=row[j]; result=window.slice(starts[j],j);
    }
  }
  return result;
}

export function proofread(segments, script) {
  const ref=clean(script);
  if (!ref || !segments.length) return false;
  undoProof(segments);
  const pairs=new Map();
  for(let p=0;p<ref.length-1;p++) {
    const key=ref.slice(p,p+2);
    if(!pairs.has(key)) pairs.set(key,[]);
    const hits=pairs.get(key);
    if(hits.length<32) hits.push(p);
  }
  const lines=segments.map(seg=>clean(seg.text_zh_tw));
  segments.forEach((seg,i)=>{
    const s=lines[i], before=seg.text_zh_tw;
    if(seg.manual) return;
    const left=lines[i-1]?.slice(-6)||'', right=lines[i+1]?.slice(0,6)||'';
    const stamp={before,was:seg.needs_review,after:before};
    const ask=note=>{seg.proof={...stamp,kind:'check',note};seg.needs_review=true;};
    if (!s || s.length>180) return ask('請回聽確認內容與斷句');
    const anchored=target=>[left+target+right,left+target,target+right,target].some(context=>
      context.length>=7 && ref.includes(context) && ref.indexOf(context)===ref.lastIndexOf(context));
    if (ref.includes(s) && (s.length>=5 || anchored(s))) {
      seg.proof={...stamp,kind:'match',note:'與原稿用字相符'};
      return;
    }
    const matches=[];
    for(const [wrong,correct] of terms) {
      if(!before.includes(wrong) || before.indexOf(wrong)!==before.lastIndexOf(wrong)) continue;
      const after=before.replace(wrong,correct);
      const target=clean(after);
      if(ref.includes(s) || !anchored(target)) continue;
      matches.push({after,note:wrong+' → '+correct});
    }
    if(matches.length===1 && !(seg.confidence!=null && seg.confidence<.72)) {
      seg.proof={...stamp,...matches[0],kind:'fixed'};
      seg.text_zh_tw=matches[0].after;
    } else {
      const hint=nearby(s,ref,pairs);
      ask(hint?'原稿附近寫的是「'+hint+'」，請依原音確認':'未能對齊，可能是臨場口語，已保留');
    }
  });
  return true;
}

export function undoProof(segments) {
  for(const seg of segments) {
    const p=seg.proof;
    if(!p) continue;
    if(!seg.manual && seg.text_zh_tw===p.after) {
      seg.text_zh_tw=p.before;
      if(!seg.reviewEdited) seg.needs_review=p.was;
    }
    delete seg.proof;
  }
}

