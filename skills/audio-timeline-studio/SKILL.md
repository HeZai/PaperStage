---
name: audio-timeline-studio
description: Stage 4 of the PaperStage AI book production pipeline. Synthesizes narration, character dialogue, vocabulary words, Foley SFX, and warm BGM via the OpenAI Audio & Music Adapter (with deterministic offline WAV fallback), computes strictly monotonic word-level timestamps, and compiles declarative autoPlayTimeline cues.
---

# Stage 4 — Audio & Timeline Studio (`audio-timeline-studio`)

## Purpose
Produce all spoken audio, vocabulary clips, Foley SFX, warm BGM, word-level karaoke timestamps, and synchronized `autoPlayTimeline` cues for every spread.

## Entry Points
- **Programmatic**: `runAudioTimelineStudio(storyBible, popupMotion, options)` & `validateAudioTimeline(pkg, popupMotion)` in `packages/pipeline/src/stages/audioTimelineStudio.ts`
- **Audio Adapter**: `OpenAIAudioAdapter` in `packages/pipeline/src/audio/openaiAudioAdapter.ts`

## OpenAI Audio & Music Adapter Configuration
Read strictly from local environment variables or `.env.local` (never hardcoded or logged):
- `OPENAI_API_KEY`: Enables live OpenAI audio generation when set (unless `--offline` or `--dry-run` is passed).
- `OPENAI_BASE_URL`: Optional custom endpoint (default `https://api.openai.com/v1`).
- `OPENAI_TTS_MODEL`: Speech/narration/word model (default `gpt-4o-mini-tts`).
- `OPENAI_TTS_VOICE`: Voice preset (default `coral`).
- `OPENAI_SFX_MODEL`: Foley SFX model (default falls back to `OPENAI_AUDIO_MODEL` / `gpt-audio`).
- `OPENAI_MUSIC_MODEL`: Warm BGM model (default falls back to `OPENAI_AUDIO_MODEL` / `gpt-audio`).
- `OPENAI_AUDIO_MODEL`: Shared fallback model for SFX & BGM (default `gpt-audio`).

## Offline Fallback Policy
When `OPENAI_API_KEY` is unset or `--offline` / `--dry-run` is passed, `OpenAIAudioAdapter` automatically falls back to `synthesizeOfflineWav` (`packages/pipeline/src/audio/offlineWav.ts`), generating lightweight valid RIFF/WAVE 16-bit PCM `.wav` files with `offlineFallback: true` markers so CI, tests, and local previews succeed with zero errors.

## Output Contract (`AudioTimelinePackage`)
- `provider`: `"openai"` | `"offline-fallback"`
- `bgmAsset`: Generated BGM track metadata + audio buffer.
- `spreads[]`: `sentences[]` (with `WordTimestamp[]`), `audioTracks[]`, `autoPlayTimeline` (`TimelineSpec`), `interactiveTask` (with `promptAudioTrackId`), updated `hotspots[]` (with `audioTrackId`), and `generatedAssets[]`.

## Automated QA Gate (`validateAudioTimeline`)
1. **Strict word timestamp monotonicity**: Every word has `0 <= startMs < endMs` and `word[i].startMs >= word[i - 1].endMs`.
2. **5–7yo speech pacing**: Individual word duration in `[140ms, 1400ms]` and average sentence pacing in `[60, 190]` WPM.
3. **Zero dangling references**: Every `audioTrackId`, `characterId`, `mechanismId`, `sentenceId`, and `hotspot` link resolves to an existing entity on that spread.
4. **Secret hygiene**: Any error message or diagnostic output passes through `redactSecrets` so `OPENAI_API_KEY` can never leak.
