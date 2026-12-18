import { computeAudioStats, TARGET_SAMPLE_RATE } from './audio-decoder.js';

export async function readVideo(file, progress, signal) {
  let input;
  try {
    const { Input, BlobSource, ALL_FORMATS, AudioBufferSink, EncodedPacketSink } = await import('https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs');
    input = new Input({source: new BlobSource(file), formats: ALL_FORMATS});
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('這支影片沒有音軌，請選擇有錄到聲音的版本。');
    if (!await track.canDecode()) return null;
    const durationSec = await input.computeDuration();
    if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
    progress?.('已找到音軌，正在分段讀取原片聲音…');
    const sink = new AudioBufferSink(track);
    const pcm = new Float32Array(Math.ceil(durationSec * TARGET_SAMPLE_RATE));
    // Some decoder implementations collapse gaps between AAC packets.
    // Retain the presentation times from the container before decoding.
    const times = [];
    if (await track.getCodec() === 'aac') {
      for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, {metadataOnly:true})) {
        signal?.throwIfAborted();
        times.push(packet.timestamp);
      }
    }
    let decoded = 0;
    let lastEnd = 0;
    for await (const item of sink.buffers()) {
      const {buffer} = item;
      const timestamp = times[decoded] ?? item.timestamp;
      lastEnd = timestamp + buffer.duration;
      signal?.throwIfAborted();
      const offset = Math.round(timestamp * TARGET_SAMPLE_RATE);
      const length = Math.round(buffer.duration * TARGET_SAMPLE_RATE);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const samples = buffer.getChannelData(c);
        for (let i = Math.max(0, -offset); i < length && offset + i < pcm.length; i++) {
          pcm[offset+i] += samples[Math.floor(i * buffer.sampleRate / TARGET_SAMPLE_RATE)] / buffer.numberOfChannels;
        }
      }
      decoded++;
    }
    if (!decoded) return null;
    if ((times.length && times.length !== decoded) || Math.abs(lastEnd - await track.computeDuration()) > 0.25) {
      throw new Error('音軌時間無法配對，請從原片 0 秒抽出完整音檔再轉錄。');
    }
    if (computeAudioStats(pcm).peak < 0.0001) throw new Error('影片音軌全程靜音，請確認錄音來源。');
    return pcm;
  } catch (error) {
    if (signal?.aborted || /沒有音軌|全程靜音|時間無法配對/.test(error.message)) throw error;
    if (error instanceof RangeError) throw new Error('影片解碼需要更多記憶體，請改用電腦或從原片 0 秒抽出完整音軌。');
    progress?.('分軌解碼未完成，正在嘗試瀏覽器內建解碼…');
    return null;
  } finally { input?.dispose(); }
}