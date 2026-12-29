import { afterEach, describe, expect, it, vi } from 'vitest';
import catalog from '../../../public/books/index.json';
import { fetchResource } from '../../data/resources.ts';
import { getSharedAudioContext, unlockWebAudio } from '../../engine/audioUnlock.ts';
import { chooseScore, soundscape, type Effect } from '../soundscape.ts';

vi.mock('../../data/resources.ts', () => ({ fetchResource: vi.fn() }));
vi.mock('../../engine/audioUnlock.ts', () => ({ unlockWebAudio: vi.fn(), getSharedAudioContext: vi.fn() }));

const settle = () => new Promise<void>((done) => setTimeout(done, 0));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done });
  return { promise, resolve };
}

function recording() {
  const data = [1, -1].map((sign) => Float32Array.from({ length: 1000 }, (_, i) => sign * i / 1000));
  return {
    duration: 10, sampleRate: 100, length: 1000, numberOfChannels: 2,
    getChannelData: (index: number) => data[index]!,
  } as AudioBuffer;
}

function setup() {
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
  const hide = (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  const clock = {
    state: 'running', currentTime: 1, resume: vi.fn(async () => {}), suspend: vi.fn(), close: vi.fn(),
  };
  const gain = () => ({
    context: clock, connect: vi.fn(), disconnect: vi.fn(),
    gain: {
      value: 1, setValueAtTime: vi.fn(), cancelScheduledValues: vi.fn(), linearRampToValueAtTime: vi.fn(),
    },
  });
  const source = () => ({
    buffer: null as AudioBuffer | null, loop: false, loopStart: 0, soundscapeClip: '',
    onended: null as (() => void) | null,
    start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn(),
  });
  const gains: ReturnType<typeof gain>[] = [];
  const sources: ReturnType<typeof source>[] = [];
  const ctx = Object.assign(clock, {
    destination: {},
    createGain() { const node = gain(); gains.push(node); return node },
    createBufferSource() { const node = source(); sources.push(node); return node },
    decodeAudioData: vi.fn(async () => recording()),
  });
  vi.mocked(getSharedAudioContext).mockReturnValue(ctx as unknown as AudioContext);
  vi.mocked(unlockWebAudio).mockResolvedValue(true);
  const fetch = vi.mocked(fetchResource).mockImplementation(async () => new Response(new Uint8Array([1])));
  const clips = () => sources.map((node) => node.soundscapeClip);
  return { ctx, sources, gains, fetch, hide, clips };
}

afterEach(() => {
  soundscape.destroy();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('score selection', () => {
  it('assigns all 50 stories by setting, using the topic for new books and sky for the shelf', () => {
    const books = catalog.books.filter((book) => book.summary);
    expect(books).toHaveLength(50);
    for (const { slug } of books) {
      expect(chooseScore(slug, 'Nature')).toBe(chooseScore(slug, 'Arts'));
    }
    expect(chooseScore('bear-borrows-the-moon')).toBe('moonlight');
    expect(chooseScore('last-tomato')).toBe('garden');
    expect(chooseScore('reef-clock', 'Nature')).toBe('harbor');
    expect(chooseScore('saturday-repairs')).toBe('workshop');
    expect(chooseScore('fox-above-the-clouds')).toBe('sky');
    expect(chooseScore('another', 'Nature')).toBe('garden');
    expect(chooseScore('toString', 'constructor')).toBe('sky');
    expect(chooseScore()).toBe('sky');
  });
});

describe('library soundscape', () => {
  it('waits for the gesture, shares concurrent unlocks and retries a blocked activation', async () => {
    const { fetch, clips } = setup();
    soundscape.configure({ music: true });
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(unlockWebAudio).mockResolvedValueOnce(false);
    expect(await Promise.all([soundscape.unlock(), soundscape.unlock()])).toEqual([false, false]);
    expect(unlockWebAudio).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
    soundscape.play('open');
    await settle();
    expect(clips().sort()).toEqual(['open', 'sky']);
    expect(fetch.mock.calls.map(([url]) => url).sort()).toEqual(['/books/sounds/open.mp3', '/books/sounds/sky.mp3']);
  });

  it('loops at a contiguous sample on both channels and crossfades only when the score changes', async () => {
    const { ctx, sources, gains, clips } = setup();
    soundscape.configure({ music: true });
    await soundscape.unlock();
    await settle();
    const sky = sources[0]!;
    expect(sky.loop).toBe(true);
    expect(sky.loopStart).toBe(2.2);
    for (const ch of [0, 1]) {
      const data = sky.buffer!.getChannelData(ch);
      expect(data[780]).toBeCloseTo((ch ? -1 : 1) * 0.78);
      expect(data[999]).toBeCloseTo(data[219]!, 6);
      expect(data[220]! - data[999]!).toBeCloseTo(ch ? -0.001 : 0.001, 6);
    }
    soundscape.configure({ score: 'sky' });
    expect(clips()).toEqual(['sky']);
    ctx.currentTime = 8;
    soundscape.configure({ score: 'harbor' });
    expect(sky.stop).not.toHaveBeenCalled();
    await settle();
    expect(sky.stop).toHaveBeenCalledWith(8.6);
    expect(gains[2]!.gain.setValueAtTime).toHaveBeenLastCalledWith(1, 8);
    expect(gains[2]!.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 8.6);
    expect(gains[3]!.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 8.6);
    soundscape.configure({ score: 'sky' });
    expect(clips()).toEqual(['sky', 'harbor', 'sky']);
    expect(sources[2]!.buffer).toBe(sky.buffer);
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2);
    expect(sky.disconnect).toHaveBeenCalledOnce();
  });

  it('starts with effects only, names all six cues and keeps their original PCM', async () => {
    const { clips, sources } = setup();
    const cues: Effect[] = ['open', 'page', 'back', 'heart', 'success', 'finish'];
    for (const cue of cues) {
      soundscape.play(cue);
      await settle();
      const node = sources.at(-1)!;
      expect(node.loop).toBe(false);
      expect(node.buffer!.getChannelData(0)[999]).toBeCloseTo(0.999);
      node.onended!();
      expect(node.disconnect).toHaveBeenCalledOnce();
    }
    expect(clips()).toEqual(cues);
  });

  it('ducks both buses before or during speech and mutes each independently', async () => {
    const { sources, gains, ctx, clips } = setup();
    soundscape.duck(true);
    soundscape.configure({ music: true, effects: false });
    await soundscape.unlock();
    soundscape.play('back');
    await settle();
    expect(clips()).toEqual(['sky']);
    const [music, effects] = gains.map((g) => g.gain);
    expect(music!.value).toBeLessThan(0.1);
    expect(effects!.value).toBeLessThan(0.2);
    soundscape.duck(false);
    expect(music!.linearRampToValueAtTime).toHaveBeenCalledWith(0.34, 1.4);
    expect(effects!.linearRampToValueAtTime).toHaveBeenCalledWith(0.55, 1.2);
    soundscape.configure({ effects: true });
    soundscape.play('heart');
    await settle();
    soundscape.duck(true);
    expect(music!.linearRampToValueAtTime).toHaveBeenLastCalledWith(music!.value, 1.06);
    expect(effects!.linearRampToValueAtTime).toHaveBeenLastCalledWith(effects!.value, 1.03);
    soundscape.configure({ music: false });
    expect(sources[0]!.stop).toHaveBeenCalled();
    expect(sources[1]!.stop).not.toHaveBeenCalled();
    soundscape.configure({ effects: false });
    expect(sources[1]!.stop).toHaveBeenCalled();
    expect(ctx.suspend).not.toHaveBeenCalled();
  });

  it('coalesces rapid taps, drops an outdated effect and cancels a muted in-flight cue', async () => {
    const { ctx, fetch, clips } = setup();
    const first = deferred<AudioBuffer>();
    ctx.decodeAudioData.mockReturnValueOnce(first.promise);
    for (let i = 0; i < 20; i++) soundscape.play('page');
    await settle();
    soundscape.play('page');
    await settle();
    expect(fetch).toHaveBeenCalledOnce();
    soundscape.play('back');
    first.resolve(recording());
    await settle();
    expect(fetch.mock.calls[0]![1]!.signal!.aborted).toBe(true);
    expect(clips()).toEqual(['back']);
    const next = deferred<AudioBuffer>();
    ctx.decodeAudioData.mockReturnValueOnce(next.promise);
    soundscape.play('success');
    await settle();
    soundscape.configure({ effects: false });
    soundscape.configure({ effects: true });
    next.resolve(recording());
    await settle();
    expect(clips()).toEqual(['back']);
  });

  it('never starts a stale route or a cancelled download, even if decoding ignores abort', async () => {
    const { ctx, clips, sources } = setup();
    const late = deferred<AudioBuffer>();
    await soundscape.unlock();
    soundscape.configure({ music: true, score: 'garden' });
    await settle();
    ctx.decodeAudioData.mockReturnValueOnce(late.promise);
    soundscape.configure({ score: 'sky' });
    await settle();
    soundscape.configure({ score: 'garden' });
    late.resolve(recording());
    await settle();
    expect(clips()).toEqual(['garden']);
    expect(sources[0]!.stop).not.toHaveBeenCalled();
    soundscape.configure({ score: 'moonlight' });
    soundscape.configure({ music: false });
    await settle();
    expect(clips()).toEqual(['garden']);
  });

  it('resumes a wrapped loop at its sample position without replaying effects or pausing narration', async () => {
    const { ctx, hide, clips, sources } = setup();
    soundscape.configure({ music: true });
    await soundscape.unlock();
    await settle();
    soundscape.play('finish');
    await settle();
    ctx.currentTime = 20;
    hide(true);
    expect(sources.every((s) => s.disconnect.mock.calls.length === 1)).toBe(true);
    expect(ctx.suspend).not.toHaveBeenCalled();
    soundscape.play('heart');
    ctx.currentTime = 90;
    hide(false);
    await settle();
    expect(clips()).toEqual(['sky', 'finish', 'sky']);
    expect(sources[2]!.start).toHaveBeenCalledWith(90, expect.closeTo(3.4));
    hide(true);
    soundscape.configure({ score: 'moonlight' });
    hide(false);
    await settle();
    expect(sources[3]!.start).toHaveBeenCalledWith(90, 0);
  });

  it('lets the next real gesture retry while automatic resume is still blocked', async () => {
    const { ctx, hide, clips } = setup();
    soundscape.configure({ music: true });
    await soundscape.unlock();
    await settle();
    hide(true);
    const pending = deferred<void>();
    ctx.state = 'suspended';
    ctx.resume.mockReturnValueOnce(pending.promise);
    hide(false);
    expect(ctx.resume).toHaveBeenCalledOnce();
    vi.mocked(unlockWebAudio).mockImplementationOnce(async () => {
      ctx.state = 'running';
      return true;
    });
    await soundscape.unlock();
    expect(clips()).toEqual(['sky', 'sky']);
    pending.resolve();
    await settle();
    expect(clips()).toHaveLength(2);
  });

  it('cancels both pending decodes when leaving for the stage and clears the listener on destroy', async () => {
    const { ctx, fetch, clips, hide } = setup();
    const late = deferred<AudioBuffer>();
    ctx.decodeAudioData.mockReturnValue(late.promise);
    soundscape.configure({ music: true });
    soundscape.play('page');
    await settle();
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2);
    soundscape.configure({ music: false, effects: false });
    expect(fetch.mock.calls.every(([, options]) => options?.signal?.aborted)).toBe(true);
    late.resolve(recording());
    await settle();
    expect(clips()).toEqual([]);
    soundscape.configure({ music: true });
    await settle();
    soundscape.destroy();
    hide(true);
    hide(false);
    expect(clips()).toEqual(['sky']);
  });

  it('recovers from fetch and decode errors and can be remounted after a late unlock', async () => {
    const { ctx, fetch, hide, clips, sources } = setup();
    const pending = deferred<boolean>();
    vi.mocked(unlockWebAudio).mockReturnValueOnce(pending.promise);
    soundscape.play('open');
    soundscape.destroy();
    pending.resolve(true);
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));
    ctx.decodeAudioData.mockRejectedValueOnce(new Error('bad mp3'));
    for (let i = 0; i < 3; i++) {
      soundscape.play('heart');
      await settle();
    }
    expect(clips()).toEqual(['heart']);
    soundscape.destroy();
    hide(true);
    hide(false);
    expect(sources[0]!.disconnect).toHaveBeenCalledOnce();
    expect(ctx.close).not.toHaveBeenCalled();
  });
});
