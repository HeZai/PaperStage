/**
 * iPad Safari Web Audio API unlock utility.
 * Must be invoked directly inside a user gesture handler (e.g., Cover "Open Book" click/tap).
 */

let sharedAudioContext: AudioContext | null = null;

export function getSharedAudioContext(): AudioContext | null {
  return sharedAudioContext;
}

export async function unlockWebAudio(): Promise<boolean> {
  if (typeof window === 'undefined') {
    return false;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    return false;
  }

  try {
    if (!sharedAudioContext) {
      sharedAudioContext = new AudioCtx();
    }

    if (sharedAudioContext.state === 'suspended') {
      await sharedAudioContext.resume();
    }

    // Play a 1-sample silent buffer to satisfy iOS Safari audio unlock heuristics
    const buffer = sharedAudioContext.createBuffer(1, 1, 22050);
    const source = sharedAudioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(sharedAudioContext.destination);
    source.start(0);

    return sharedAudioContext.state === 'running';
  } catch {
    return false;
  }
}
