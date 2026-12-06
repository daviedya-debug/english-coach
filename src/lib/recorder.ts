import type { AudioClip } from './ai';

export interface Recorder {
  stop(): Promise<AudioClip>;
  cancel(): void;
}

const TARGET_RATE = 16000;

/**
 * Records the microphone and returns 16 kHz mono 16-bit WAV.
 * WAV is accepted by Gemini and works the same in every browser (MediaRecorder formats differ).
 */
export async function startRecorder(maxSeconds: number, onAutoStop: () => void): Promise<Recorder> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('此瀏覽器不支援麥克風，或網址不是 https / Microphone is not available (needs https or localhost).');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const AC: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let peak = 0;
  let closed = false;

  proc.onaudioprocess = (e) => {
    const data = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
  };
  source.connect(proc);
  proc.connect(ctx.destination); // output stays silent; some browsers only run the node when connected

  const timer = window.setTimeout(onAutoStop, maxSeconds * 1000);

  const release = () => {
    if (closed) return;
    closed = true;
    window.clearTimeout(timer);
    proc.onaudioprocess = null;
    try {
      source.disconnect();
      proc.disconnect();
    } catch {
      /* ignore */
    }
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => undefined);
  };

  return {
    cancel: release,
    stop: async () => {
      const rate = ctx.sampleRate;
      release();
      let n = 0;
      for (const c of chunks) n += c.length;
      const seconds = n / rate;
      if (seconds < 0.4) throw new Error('錄音太短，請再說一次 / Recording too short, please try again.');
      if (peak < 0.01) throw new Error('沒有收到聲音，請檢查麥克風 / No sound detected, check your microphone.');
      const merged = new Float32Array(n);
      let o = 0;
      for (const c of chunks) {
        merged.set(c, o);
        o += c.length;
      }
      const pcm = downsample(merged, rate, TARGET_RATE);
      return { mime: 'audio/wav', base64: toBase64(encodeWav(pcm, TARGET_RATE)), seconds };
    },
  };
}

function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input;
  const ratio = from / to;
  const len = Math.floor(input.length / ratio);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const f = pos - i0;
    out[i] = input[i0] * (1 - f) + input[i1] * f;
  }
  return out;
}

export function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (off: number, t: string) => {
    for (let i = 0; i < t.length; i++) v.setUint8(off + i, t.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}
