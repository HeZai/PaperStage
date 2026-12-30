import { fetchResource } from '../data/resources.ts';
import { getSharedAudioContext, unlockWebAudio } from '../engine/audioUnlock.ts';

const scores = {
  moonlight: [
    'bear-borrows-the-moon', 'hedgehog-peeks-out', 'rabbit-on-the-wall', 'grandmas-long-scarf',
    'tiny-song', 'midnight-flower', 'star-mender', 'goodbye-orchestra', 'missing-note', 'cave-of-echoes',
  ],
  garden: [
    'elephant-boots', 'seed-stretches', 'silvery-snail-trail', 'home-of-a-butterfly', 'pea-pod-lift',
    'shadow-race', 'snail-shortcut', 'indigo-garden', 'cicada-coat', 'last-tomato',
  ],
  harbor: [
    'whale-takes-a-breath', 'leaf-boat-ahoy', 'tracks-in-the-snow', 'coral-grumbles', 'umbrella-fish',
    'puffin-beacon', 'fish-lantern-parade', 'reef-clock', 'the-last-ferry',
  ],
  workshop: [
    'spoon-in-the-bath', 'grumpy-little-train', 'first-cup-of-soy', 'tiger-cubs-lion-dance',
    'bus-ride-with-dad', 'blue-paint-splash', 'clay-duck', 'sock-detective', 'shadow-tailor',
    'the-longest-picture', 'wooden-spring', 'saturday-repairs',
  ],
  sky: [
    'cloud-bakery', 'pocket-for-the-wind', 'fox-above-the-clouds', 'dune-whistle', 'cloud-laundry',
    'backward-tracks', 'wind-post', 'singing-kite', 'city-of-swifts',
  ],
};

export type Score = keyof typeof scores;
export type Effect = 'open' | 'page' | 'back' | 'heart' | 'success' | 'finish';
type Clip = Score | Effect;

const bookScores = new Map<string, Score>();
for (const id of Object.keys(scores) as Score[]) {
  for (const slug of scores[id]) bookScores.set(slug, id);
}
const topicScores = new Map<string, Score>([
  ['Nature', 'garden'], ['Fantasy', 'sky'], ['Feelings', 'moonlight'], ['Everyday life', 'workshop'],
  ['Adventure', 'harbor'], ['Friendship', 'moonlight'], ['Arts', 'workshop'],
]);

export function chooseScore(slug = '', topic = ''): Score {
  return bookScores.get(slug) ?? topicScores.get(topic) ?? 'sky';
}

interface Settings { music: boolean; effects: boolean; score: Score }
const defaults: Settings = { music: false, effects: true, score: 'sky' };
const hidden = () => typeof document !== 'undefined' && document.hidden;

interface Recording { buffer: AudioBuffer; loopStart: number }
interface Voice {
  source: AudioBufferSourceNode & { soundscapeClip: Clip };
  envelope: GainNode;
  origin: number;
}
interface Channel {
  output: GainNode;
  pending?: { id: Clip; controller: AbortController };
  current?: Voice;
  fading?: Voice;
}

// Leave the intro intact for the first pass. Blend the same intro into the tail once
// on decode, then let the audio clock wrap directly to the sample after that intro.
function joinEnds(buffer: AudioBuffer) {
  const count = Math.min(Math.round(buffer.sampleRate * 2.2), Math.floor(buffer.length / 4));
  if (count < 2) return 0;
  const tail = buffer.length - count;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < count; i++) {
      const phase = i / (count - 1) * Math.PI / 2;
      data[tail + i] = data[tail + i]! * Math.cos(phase) + data[i]! * Math.sin(phase);
    }
  }
  return count / buffer.sampleRate;
}

function ramp(gain: AudioParam, target: number, now: number, seconds: number) {
  // Anchor at the current level even if the previous ramp ended a long time ago.
  const level = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(level, now);
  gain.linearRampToValueAtTime(target, now + seconds);
}

function silence(voice: Voice) {
  voice.source.onended = null;
  voice.source.stop();
  voice.source.disconnect();
  voice.envelope.disconnect();
}

// Bound each channel to one voice and one outgoing fade, even during fast navigation.
function retire(channel: Channel, seconds: number) {
  const voice = channel.current;
  if (channel.fading && (voice || !seconds)) {
    silence(channel.fading);
    channel.fading = undefined;
  }
  if (!voice) return;
  channel.current = undefined;
  if (!seconds) return silence(voice);
  channel.fading = voice;
  const now = channel.output.context.currentTime;
  ramp(voice.envelope.gain, 0, now, seconds);
  voice.source.stop(now + seconds);
}

function cancel(channel: Channel, seconds: number) {
  channel.pending?.controller.abort();
  channel.pending = undefined;
  retire(channel, seconds);
}

function channel(ctx: AudioContext, level: number): Channel {
  const output = ctx.createGain();
  output.gain.value = level;
  output.connect(ctx.destination);
  return { output };
}

class Soundscape {
  private settings = defaults;
  private speaking = false;
  private graph?: { ctx: AudioContext; music: Channel; effects: Channel };
  private unlocking?: Promise<boolean>;
  private readonly cache = new Map<Clip, Recording>();
  private effectRequest = 0;
  private position = 0;

  // For -19 LUFS scores and -20 LUFS cues, keep spoken English (-17 LUFS) out front.
  private get musicLevel() { return this.speaking ? 0.09 : 0.34 }
  private get effectsLevel() { return this.speaking ? 0.18 : 0.55 }

  configure(settings: Partial<Settings>) {
    const previous = this.settings;
    this.settings = { ...previous, ...settings };
    if (previous.score !== this.settings.score || !this.settings.music) this.position = 0;
    if (!this.settings.effects) {
      this.effectRequest++;
      if (this.graph) cancel(this.graph.effects, 0.025);
    }
    this.updateScore();
  }

  /** Call in a trusted pointer or keyboard event. Never suspend the shared narration context. */
  unlock(): Promise<boolean> {
    if (hidden()) return Promise.resolve(false);
    if (this.graph?.ctx.state === 'running') {
      this.updateScore();
      return Promise.resolve(true);
    }
    if (this.unlocking) return this.unlocking;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.visibility);
    const pending = unlockWebAudio().then((ok) => {
      const ctx = getSharedAudioContext();
      if (this.unlocking !== pending || !ok || !ctx) return false;
      if (!this.graph) {
        this.graph = { ctx, music: channel(ctx, this.musicLevel), effects: channel(ctx, this.effectsLevel) };
      }
      this.updateScore();
      return true;
    }).catch(() => false).finally(() => {
      if (this.unlocking === pending) this.unlocking = undefined;
    });
    this.unlocking = pending;
    return pending;
  }

  play(id: Effect) {
    if (!this.settings.effects || hidden()) return;
    const effects = this.graph?.effects;
    if (effects?.pending && effects.pending.id !== id) {
      effects.pending.controller.abort();
      effects.pending = undefined;
    }
    const request = ++this.effectRequest;
    void this.unlock().then((ready) => {
      if (ready && request === this.effectRequest && this.graph && !hidden()) {
        void this.start(this.graph.effects, id);
      }
    });
  }

  duck(speaking: boolean) {
    if (this.speaking === speaking) return;
    this.speaking = speaking;
    if (!this.graph) return;
    const { ctx, music, effects } = this.graph;
    ramp(music.output.gain, this.musicLevel, ctx.currentTime, speaking ? 0.06 : 0.4);
    ramp(effects.output.gain, this.effectsLevel, ctx.currentTime, speaking ? 0.03 : 0.2);
  }

  private updateScore() {
    if (!this.graph || hidden()) return;
    if (!this.settings.music) cancel(this.graph.music, 0.14);
    else if (this.graph.ctx.state === 'running') void this.start(this.graph.music, this.settings.score);
  }

  private async start(bus: Channel, id: Clip) {
    if (!this.graph || bus.pending?.id === id) return;
    const { ctx, music } = this.graph;
    const loop = bus === music;
    bus.pending?.controller.abort();
    bus.pending = undefined;
    if (loop && bus.current?.source.soundscapeClip === id) return;

    const controller = new AbortController();
    const { signal } = controller;
    bus.pending = { id, controller };
    try {
      let recording = this.cache.get(id);
      if (!recording) {
        const response = await fetchResource('/books/sounds/' + id + '.mp3', { signal });
        if (!response.ok) throw Error('Sound unavailable');
        const bytes = await response.arrayBuffer();
        if (signal.aborted) return;
        const buffer = await ctx.decodeAudioData(bytes);
        if (signal.aborted) return;
        recording = { buffer, loopStart: loop ? joinEnds(buffer) : 0 };
        // Keep only the shelf and most recent book score (48s stereo PCM each).
        if (loop && id !== 'sky') {
          for (const key of this.cache.keys()) {
            if (key !== 'sky' && Object.prototype.hasOwnProperty.call(scores, key)) this.cache.delete(key);
          }
        }
        this.cache.set(id, recording);
      }
      if (hidden() || ctx.state !== 'running') return;
      const source = Object.assign(ctx.createBufferSource(), { soundscapeClip: id });
      source.buffer = recording.buffer;
      source.loop = loop;
      source.loopStart = recording.loopStart;
      const envelope = ctx.createGain();
      source.connect(envelope);
      envelope.connect(bus.output);
      const offset = loop ? this.position : 0;
      const now = ctx.currentTime;
      const voice: Voice = { source, envelope, origin: now - offset };
      source.onended = () => {
        if (bus.current === voice) bus.current = undefined;
        if (bus.fading === voice) bus.fading = undefined;
        source.disconnect();
        envelope.disconnect();
      };
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(1, now + (loop ? 0.6 : 0.006));
      source.start(now, offset);
      if (loop) this.position = 0;
      retire(bus, loop ? 0.6 : 0.02);
      bus.current = voice;
    } catch {
      // Optional sounds must never break page turns, speech or future retries.
      if (loop && !signal.aborted) retire(bus, 0.2);
    } finally {
      if (bus.pending?.controller === controller) bus.pending = undefined;
    }
  }

  private visibility = () => {
    if (hidden()) this.effectRequest++;
    if (!this.graph) return;
    const graph = this.graph;
    const { ctx, music, effects } = graph;
    if (!hidden()) {
      if (ctx.state === 'running') this.updateScore();
      else if (this.settings.music) {
        // Safari may wait for another gesture. A pending automatic resume must
        // never prevent a trusted event from calling unlockWebAudio again.
        void ctx.resume().then(() => {
          if (this.graph === graph) this.updateScore();
        }).catch(() => { /* A later gesture retries. */ });
      }
      return;
    }
    const voice = music.current;
    if (voice && voice.source.soundscapeClip === this.settings.score) {
      const length = voice.source.buffer!.duration;
      const head = voice.source.loopStart;
      const time = Math.max(0, ctx.currentTime - voice.origin);
      this.position = time < length ? time : head + (time - length) % (length - head);
    }
    cancel(music, 0);
    cancel(effects, 0);
  };

  destroy() {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibility);
    this.effectRequest++;
    this.unlocking = undefined;
    if (this.graph) {
      for (const bus of [this.graph.music, this.graph.effects]) {
        cancel(bus, 0);
        bus.output.disconnect();
      }
      this.graph = undefined;
    }
    this.cache.clear();
    this.settings = defaults;
    this.speaking = false;
    this.position = 0;
  }
}

export const soundscape = new Soundscape();
