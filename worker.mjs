const page="<!doctype html><html lang=\"zh-Hant\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>TOOL02 \u500b\u4eba\u8f49\u9304\u53f0</title><style>body{max-width:36rem;margin:2rem auto;padding:1rem;font:18px/1.6 system-ui}input,button,a{margin:.4em 0;padding:.5em}label{display:block}</style><h1>\u500b\u4eba MP3 \u8f49\u9304\u53f0</h1><p>\u53ea\u9078 KMW10 \u62bd\u51fa\u7684 speech.mp3\u3002\u8fa8\u8b58\u4f7f\u7528\u9019\u500b Worker \u6240\u5c6c\u5e33\u865f\u7684\u984d\u5ea6\u3002</p><label>\u500b\u4eba\u914d\u5c0d\u5bc6\u8a9e<input type=password id=secret autocomplete=off></label><button id=check>\u6e2c\u8a66\u9023\u7dda</button><label>\u9078\u53d6 MP3<input id=file type=file accept=\".mp3,audio/mpeg\"></label><button id=run>\u9001\u51fa MP3 \u958b\u59cb\u8fa8\u8b58</button><p id=status role=status></p><a id=download hidden download=\"transcript.json\">\u4e0b\u8f09 transcript.json \u4e26\u56de\u5230\u539f KMW10 \u5c0d\u8a71</a><script type=module>\nconst el=id=>document.getElementById(id);\nfunction show(data){el('download').href=URL.createObjectURL(new Blob([data],{type:'application/json'}));el('download').hidden=false;}\ntry{const last=sessionStorage.getItem('last');if(last)show(last)}catch{}\nasync function request(test){\nconst file=el('file').files[0]; if(!test&&(!file||!file.name.toLowerCase().endsWith('.mp3')||file.size>8388608)){el('status').textContent='\u8acb\u9078 8 MiB \u4ee5\u5167 MP3';return}\nel('run').disabled=el('check').disabled=true;\nif(!test){el('download').hidden=true;sessionStorage.removeItem('last')}\ntry{el('status').textContent='\u8655\u7406\u4e2d\uff0c\u8acb\u4fdd\u6301\u6b64\u9801\u958b\u555f';const start=performance.now();const res=await fetch(test?'/check':'/transcribe',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+el('secret').value,'Content-Type':'audio/mpeg'},body:test?null:file});const d=await res.json();if(!res.ok)throw Error(d.error);if(!test){const s=JSON.stringify(d);show(s);try{sessionStorage.setItem('last',s)}catch{}}el('status').textContent=test?'\u5df2\u9023\u7dda\uff0c\u53ef\u9078\u64c7 MP3':'\u5df2\u5b8c\u6210\uff0c\u8acb\u4e0b\u8f09\u3002\u7e3d\u8017\u6642 '+Math.round((performance.now()-start)/1000)+' \u79d2';}catch(e){el('status').textContent=e.message}finally{el('run').disabled=el('check').disabled=false}}\nel('run').onclick=()=>request(false);el('check').onclick=()=>request(true);\n</script></html>";
const model = '@cf/openai/whisper-large-v3-turbo';
const limit = 8 * 1024 * 1024;
const hex = bytes => Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,'0')).join('');

function validMp3(b) {
  let i=0;
  if (b[0]===73 && b[1]===68 && b[2]===51) {
    if (b.length<10 || b.slice(6,10).some(x=>x>127)) return false;
    i=10+b.slice(6,10).reduce((a,x)=>a*128+x,0);
    if (i>4096) return false;
  }
  let frames=0;
  while(i+4<=b.length) {
    if(b[i]!==255 || (b[i+1]&254)!==242 || (b[i+2]>>4)!==8 ||
       (b[i+2]&12)!==8 || (b[i+3]>>6)!==3) return false;
    i+=288+((b[i+2]>>1)&1); frames++;
  }
  return frames>1 && i===b.length;
}
export default { async fetch(req,env) {
  const route=new URL(req.url).pathname;
  const fail=(msg,status)=>Response.json({error:msg},{status,headers:{'Cache-Control':'no-store'}});
  if (!['/transcribe','/check'].includes(route)) return route==='/' ? new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer','Cache-Control':'no-store'}}) : fail('無此頁',404);
  if(req.method!=='POST') return fail('需要 POST',405);
  if(!env.PAIR_SECRET || env.PAIR_SECRET.length<24 || req.headers.get('Authorization')!=='Bearer '+env.PAIR_SECRET)
    return fail('請檢查個人 Worker 配對密語',401);
  if(!env.AI) return fail('尚未設定 AI binding',503);
  if(route==='/check') return Response.json({ready:true,model});
  if(req.headers.get('Content-Type')!=='audio/mpeg') return fail('只接受 MP3',415);
  const length=Number(req.headers.get('Content-Length'));
  if(!Number.isSafeInteger(length)||length<=0||length>limit) return fail('音檔長度不符',413);
  const start=Date.now();
  const bytes=new Uint8Array(await req.arrayBuffer());
  if(bytes.length!==length || !validMp3(bytes)) return fail('需要 16 kHz 單聲道 64 kbps MP3',415);
  const hash=hex(await crypto.subtle.digest('SHA-256',bytes));
  let binary='';
  for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  const before=Date.now();
  try {
    const result=await env.AI.run(model,{audio:btoa(binary),language:'zh',task:'transcribe',initial_prompt:'繁體中文逐字稿'});
    let end=0;
    const segments=result.segments.map(s=>{
      const start_ms=Math.round(s.start*1000),end_ms=Math.round(s.end*1000);
      if(!Number.isSafeInteger(start_ms)||!Number.isSafeInteger(end_ms)||start_ms<end||end_ms<=start_ms||!s.text?.trim()) throw Error();
      end=end_ms; return {start_ms,end_ms,text:s.text.trim()};
    });
    if(!segments.length) return fail('未取得含時間碼的語音段落',422);
    return Response.json({schema_version:'audio-2',derived_audio_hash:hash,status:'completed',engine:model,segments,
      timing:{receive_ms:before-start,ai_roundtrip_ms:Date.now()-before,queue_ms:null,neurons:null}},
      {headers:{'Cache-Control':'no-store'}});
  } catch {return fail('模型呼叫失敗或時間碼無效，請檢查個人額度與執行紀錄',502);}
}};
