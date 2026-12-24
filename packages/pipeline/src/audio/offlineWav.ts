/**
 * Deterministic lightweight RIFF/WAVE 16-bit PCM mono synthesizer for offline mode.
 * Produces compact, standards-compliant WAV buffers playable in browsers & Web Audio API.
 */
export interface OfflineWavOptions {
  durationMs: number;
  frequencyHz?: number;
  sampleRate?: number;
  amplitude?: number;
}

export function synthesizeOfflineWav(options: OfflineWavOptions): Uint8Array {
  const sampleRate = options.sampleRate ?? 8000;
  // Cap offline placeholder audio length to keep generated repo assets lightweight
  const clampedMs = Math.max(80, Math.min(options.durationMs, 350));
  const numSamples = Math.max(1, Math.floor((sampleRate * clampedMs) / 1000));
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = numSamples * blockAlign;
  const fileSize = 36 + dataSize;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  // RIFF chunk descriptor
  writeAscii(0, 'RIFF');
  view.setUint32(4, fileSize, true);
  writeAscii(8, 'WAVE');

  // fmt sub-chunk
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  const freq = options.frequencyHz ?? 440;
  const amp = Math.max(0, Math.min(options.amplitude ?? 0.14, 0.5));
  const attackSamples = Math.max(1, Math.floor(numSamples * 0.12));
  const releaseSamples = Math.max(1, Math.floor(numSamples * 0.2));

  for (let i = 0; i < numSamples; i++) {
    let envelope = 1;
    if (i < attackSamples) {
      envelope = i / attackSamples;
    } else if (i > numSamples - releaseSamples) {
      envelope = Math.max(0, (numSamples - i) / releaseSamples);
    }

    const t = i / sampleRate;
    const sample =
      Math.sin(2 * Math.PI * freq * t) * 0.75 +
      Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.25;
    const pcm = Math.round(sample * envelope * amp * 32767);
    view.setInt16(44 + i * 2, pcm, true);
  }

  return new Uint8Array(buffer);
}

/**
 * Verifies a buffer starts with a valid RIFF/WAVE header.
 */
export function isValidWavBuffer(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 44) return false;
  const riff = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
  const wave = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
  const fmt = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
  return riff === 'RIFF' && wave === 'WAVE' && fmt === 'fmt ';
}
