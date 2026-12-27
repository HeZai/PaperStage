import type { SpreadSpec } from '@paperstage/schema';
import { resource } from '../../data/stageResource.ts';
import clips from '../../data/voiceClips.json';

export interface VoiceClip {
  url: string;
  offset: number;
  duration?: number;
  id?: string;
}

interface VoiceBankManifest {
  clips?: Record<string, [number, number]>;
  texts?: Record<string, string>;
}

interface ActiveVoiceBank {
  slug: string;
  audioUrl: string;
  byId: Map<string, VoiceClip>;
  byText: Map<string, VoiceClip>;
}

function token(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .replaceAll('‘', "'")
    .replaceAll('“', '')
    .replaceAll('”', '')
    .replace(/[?!.,";:…—–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const voices = new Map<string, VoiceClip>();
const tracks = {
  words: 'words',
  objects: 'objects',
  exploration: 'explore',
  pip: 'pip-talk',
  momo: 'momo-talk',
  buzzy: 'buzzy-talk',
} as const;
for (const part of Object.keys(tracks) as (keyof typeof tracks)[]) {
  for (const [phrase, [offset, duration]] of Object.entries(clips[part])) {
    voices.set(phrase, {
      url: '/voice/' + tracks[part] + '.mp3',
      offset: offset!,
      duration,
      id: phrase,
    });
  }
}

let activeVoiceBank: ActiveVoiceBank | null = null;
let voiceBankGeneration = 0;

/**
 * 将音频切片偏移编码为轻量 URL 片段，兼容既有的字符串 URL 传递链路。
 */
export function encodeClipUrl(
  url: string,
  startMs?: number,
  durationMs?: number,
  id?: string,
): string {
  if (startMs === undefined) return url;
  const clean = stripClipFragment(url);
  const start = Math.max(0, Math.round(startMs));
  const dur = Math.max(0, Math.round(durationMs ?? 0));
  const suffix = id ? `,${encodeURIComponent(id)}` : '';
  return `${clean}#clip=${start},${dur}${suffix}`;
}

/**
 * 剥离 URL 尾部的 `#clip=...` 切片参数，返回真实的网络请求与缓存键地址。
 */
export function stripClipFragment(url: string): string {
  const hashIndex = url.indexOf('#clip=');
  return hashIndex >= 0 ? url.slice(0, hashIndex) : url;
}

/**
 * 解析包含或不包含 `#clip=startMs,durationMs[,id]` 的语音地址。
 */
export function parseClipUrl(url: string): VoiceClip {
  const hashIndex = url.indexOf('#clip=');
  if (hashIndex < 0) return { url, offset: 0 };
  const cleanUrl = url.slice(0, hashIndex);
  const raw = url.slice(hashIndex + '#clip='.length);
  const [startStr, durStr, encodedId] = raw.split(',');
  const startMs = Number(startStr);
  const durMs = Number(durStr);
  return {
    url: cleanUrl,
    offset: Number.isFinite(startMs) && startMs > 0 ? startMs / 1000 : 0,
    duration: Number.isFinite(durMs) && durMs > 0 ? durMs / 1000 : undefined,
    id: encodedId ? decodeURIComponent(encodedId) : undefined,
  };
}

/**
 * 加载当前 3D 机关书的专属语音雪碧图索引（voice.json），供整句、单词、任务提示、鼓励语与角色短句切片播放。
 */
export async function loadVoiceBank(
  slug: string,
  manifestUrl: string,
  audioUrl: string,
  fetcher?: typeof fetch,
): Promise<void> {
  const gen = ++voiceBankGeneration;
  const fetchFn = fetcher ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchFn) return;

  try {
    const response = await fetchFn(resource(manifestUrl));
    if (!response.ok) return;
    const data = (await response.json()) as VoiceBankManifest;
    if (gen !== voiceBankGeneration) return;

    const byId = new Map<string, VoiceClip>();
    const byText = new Map<string, VoiceClip>();
    const cleanAudioUrl = stripClipFragment(audioUrl);

    for (const [id, range] of Object.entries(data.clips ?? {})) {
      if (!Array.isArray(range) || range.length < 2) continue;
      const [startMs, durationMs] = range;
      if (!Number.isFinite(startMs) || !Number.isFinite(durationMs) || durationMs <= 0) continue;
      const clip: VoiceClip = {
        url: cleanAudioUrl,
        offset: Math.max(0, startMs) / 1000,
        duration: durationMs / 1000,
        id,
      };
      byId.set(id, clip);
      if (id.startsWith('word-')) {
        const key = token(id.slice(5));
        if (key && !byText.has(key)) byText.set(key, clip);
      }
    }

    for (const [rawText, clipId] of Object.entries(data.texts ?? {})) {
      const clip = byId.get(clipId);
      const key = token(rawText);
      if (clip && key) byText.set(key, clip);
    }

    activeVoiceBank = {
      slug,
      audioUrl: cleanAudioUrl,
      byId,
      byText,
    };
  } catch {
    // 语音索引加载失败时保持静默，由上层按普通 URL 或兜底机制处理
  }
}

/**
 * 清空当前书的专属语音雪碧图（例如切回 Pip's Honey Picnic 时调用）。
 */
export function clearVoiceBank(): void {
  voiceBankGeneration += 1;
  activeVoiceBank = null;
}

/**
 * 返回当前已加载语音雪碧图对应的音频 URL，供 AudioMixer 锁定解码缓存不被逐出。
 */
export function getActiveVoiceBankAudioUrl(): string | undefined {
  return activeVoiceBank?.audioUrl;
}

/**
 * 按文本或显式 URL 解析语音切片（单位：秒，含前后自然气息留白）。
 */
export function voiceClip(text: string, url?: string): VoiceClip | undefined {
  const key = token(text);
  if (url) {
    if (url.includes('#clip=')) {
      return parseClipUrl(url);
    }
    if (activeVoiceBank && stripClipFragment(url) === activeVoiceBank.audioUrl) {
      const matched =
        activeVoiceBank.byText.get(key) ??
        activeVoiceBank.byId.get(key) ??
        activeVoiceBank.byId.get('word-' + key);
      if (matched) return matched;
    }
    return { url, offset: 0, id: key || url };
  }
  if (activeVoiceBank) {
    const matched =
      activeVoiceBank.byText.get(key) ??
      activeVoiceBank.byId.get(key) ??
      activeVoiceBank.byId.get('word-' + key);
    if (matched) return matched;
  }
  return voices.get(key);
}

/**
 * 优先解析本书自身的单词发音音轨（含雪碧图 startMs/durationMs 切片编码）；
 * 离线管线生成的正弦占位音频则交由本地英文词库兜底。
 */
export function wordTrack(spread: SpreadSpec, text: string, offline: boolean, id?: string): string | undefined {
  if (offline) return;
  const key = token(text);
  const trackId =
    id ??
    spread.hotspots.find((h) => h.audioTrackId && token(h.spokenWord) === key)?.audioTrackId ??
    spread.sentences
      .flatMap((s) => s.words)
      .find((w) => w.audioTrackId && token(w.word) === key)?.audioTrackId ??
    spread.audioTracks.find((t) => t.role === 'word-pronunciation' && t.id === 'word-' + key)?.id;
  if (!trackId) return;
  const track = spread.audioTracks.find((t) => t.id === trackId && t.role === 'word-pronunciation');
  if (!track) return;
  return encodeClipUrl(track.src, track.startMs, track.durationMs, track.id);
}
