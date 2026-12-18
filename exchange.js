import { prepareAudioSource, encodePcm16kToWavBlob } from './audio-decoder.js';

export function receiveRecording(select, state) {
  const nonce = location.hash.match(/^#take=([a-f0-9-]{36})$/)?.[1];
  const source = window.opener;
  if (!nonce || !source) return;
  const preview = location.hostname === 'listen-review.dino-transcript-studio.pages.dev';
  const origin = 'https://' + (preview ? 'studio-ui-preview.' : '') + 'dino-voice-studio.pages.dev';
  function receive(event) {
    if (event.origin !== origin || event.source !== source || event.data?.nonce !== nonce || event.data.type !== 'take') return;
    window.removeEventListener('message', receive);
    const {file, script} = event.data;
    if (state.running || state.selectedFile || !(file instanceof File) || file.size < 44 || !/\.wav$/i.test(file.name)) {
      source.postMessage({type:'failed', nonce}, origin);
      return;
    }
    select(file);
    document.getElementById('script').value = typeof script === 'string' ? script.slice(0,120000) : '';
    document.getElementById('engine-mode').value = 'browser_local';
    document.getElementById('engine-mode').dispatchEvent(new Event('change'));
    source.postMessage({type:'received', nonce}, origin);
    history.replaceState(null, '', location.pathname);
    window.opener = null;
  }
  window.addEventListener('message', receive);
  source.postMessage({type:'ready', nonce}, origin);
}

export async function digest(file) {
  if (file.size <= 16 * 1024 * 1024) {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('');
  }
  const {createSHA256} = await import('https://cdn.jsdelivr.net/npm/hash-wasm@4.13.0/dist/index.esm.js');
  const hash = await createSHA256();
  for (let pos = 0; pos < file.size; pos += 4194304) {
    hash.update(new Uint8Array(await file.slice(pos,pos + 4194304).arrayBuffer()));
  }
  return hash.digest();
}

export async function downloadBundle(file, json, srt) {
  const {zipSync, strToU8} = await import('https://cdn.jsdelivr.net/npm/fflate@0.8.4/esm/browser.js');
  if (await digest(file) !== json.source_signature?.sha256) throw new Error('原音已變更，請重新配對或轉錄。');
  let audio = file;
  let name = 'source.' + (file.name.match(/\.(wav|mp3|m4a|aac|ogg|flac)$/i)?.[1] || 'wav').toLowerCase();
  if (file.type.startsWith('video/') || !/\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(file.name)) {
    const track = await prepareAudioSource(file);
    try {
      if (track.durationMs !== json.duration_ms) throw new Error('音軌片長不符，請重新轉錄。');
      audio = encodePcm16kToWavBlob(await track.getChunk(0,track.durationSec));
      name = 'source.wav';
    } finally { track.dispose(); }
  }
  json.audio = {filename:name, sha256:await digest(audio), duration_ms:json.duration_ms};
  const bytes = zipSync({
    [name]:new Uint8Array(await audio.arrayBuffer()),
    'transcript.json':strToU8(JSON.stringify(json,null,2)),
    'transcript.srt':strToU8(srt)
  }, {level:0});
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(new Blob([bytes], {type:'application/zip'}));
  anchor.download = 'Dino-edit.zip';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 60000);
}