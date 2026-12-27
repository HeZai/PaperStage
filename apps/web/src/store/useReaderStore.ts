import { create } from 'zustand';
import type { BookManifest, ReadingMode } from '@paperstage/schema';
import {
  BUNDLED_BOOK_ITEM,
  BUNDLED_BOOK_SLUG,
  fetchBookshelfCatalog,
  loadBookManifestBySlug,
  type BookshelfBookItem,
} from '../data/bookLoader.ts';
import { pipsHoneyPicnicManifest } from '../data/pipsHoneyPicnic.ts';
import { clearVoiceBank, getAudioMixer, loadVoiceBank } from '../engine/audio/index.ts';
import { clamp01 } from '../engine/pageCurve.ts';
import { getBookStageModule } from '../engine/paper/bookRegistry.ts';
import {
  evaluateInteractiveTaskInteraction,
  resolveTaskHintTargets,
  setActiveDialogueBook,
  type TaskInteractionEvent,
} from '../engine/readingModes/index.ts';
import type { TimelineRunnerStatus } from '../engine/timeline/index.ts';

/** 读取当前书在 bookRegistry 中的专属 BGM 地址（Pip 无外部 BGM，返回 undefined） */
function bookBgmUrl(bookId: string): string | undefined {
  return getBookStageModule(bookId)?.audio?.bgmUrl;
}

/** 同步当前书的专属 SFX/语音雪碧图与角色对话上下文（切回 Pip 时自动清空，保持 Pip 原行为不变） */
function syncBookMediaContext(bookId: string): void {
  const mixer = getAudioMixer();
  const mod = getBookStageModule(bookId);
  if (mod) {
    setActiveDialogueBook(mod.slug);
    if (mod.audio) {
      void mixer.loadSfxBank(mod.slug, mod.audio.sfxManifestUrl, mod.audio.sfxUrl);
      void loadVoiceBank(mod.slug, mod.audio.voiceManifestUrl, mod.audio.voiceUrl);
    } else {
      mixer.clearSfxBank();
      clearVoiceBank();
    }
  } else {
    setActiveDialogueBook(null);
    mixer.clearSfxBank();
    clearVoiceBank();
  }
}

/** 启动当前书对应的 BGM（Pip 不传参走原合成器，10 本新书传入专属 bgmUrl） */
function playBookBgm(bookId: string): void {
  const mixer = getAudioMixer();
  const bgmUrl = bookBgmUrl(bookId);
  if (bgmUrl) mixer.startBgm(bgmUrl);
  else mixer.startBgm();
}

/** 在 HTTP 页面中将当前选中的书同步到 `?book=<slug>`，便于分享链接与刷新保持 */
function syncBookUrlParam(slug: string): void {
  if (typeof window === 'undefined' || !window.location.protocol.startsWith('http')) return;
  try {
    const url = new URL(window.location.href);
    if (slug === BUNDLED_BOOK_SLUG) url.searchParams.delete('book');
    else url.searchParams.set('book', slug);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    // 忽略受限上下文中的历史记录异常
  }
}

interface CameraFocusRequest {
  target: [number, number, number];
  zoomFactor?: number;
  holdSeconds?: number;
}

export interface PageTurnState {
  active: boolean;
  toIndex: number;
  /** In both directions 0 means the current scene and 1 means the destination. */
  progress: number;
  targetProgress: 0 | 1;
  isDragging: boolean;
}

export interface FloatingBadgeState {
  title: string;
  subtitle?: string;
  token: number;
}

export interface SpreadTaskProgress {
  completed: boolean;
  feedbackMessage: string;
}

interface ReaderStore {
  manifest: BookManifest;
  availableBooks: BookshelfBookItem[];
  activeBookSlug: string;
  isLoadingBook: boolean;
  failedBook: string | null;
  finished: boolean;
  isBookOpen: boolean;
  coverOpenProgress: number;
  currentSpreadIndex: number;
  turnState: PageTurnState;
  readingMode: ReadingMode;
  selectedWordIndex: number | null;
  audioUnlocked: boolean;
  isMuted: boolean;

  /** Word-level karaoke & timeline playback state */
  activeSentenceId: string | null;
  activeWordIndex: number | null;
  timelineStatus: TimelineRunnerStatus;
  autoReadPaused: boolean;
  replayToken: number;
  sentencePlaybackRequest: number;
  wordPlaybackRequest: { word: string } | null;
  promptReplayToken: number;

  /** Floating vocabulary / character dialogue pill */
  activeFloatingBadge: FloatingBadgeState | null;

  /** Per-spread interactive task completion & gentle hint state */
  taskStateBySpread: Record<string, SpreadTaskProgress>;

  /** Target interactProgress [0..1] per mechanism ID */
  mechanismProgress: Record<string, number>;
  /** Automatic story cues never overwrite a reader’s own arrangement. */
  savedPlayPose: Record<string, number> | null;
  /** When non-null, user is dragging an interactive mechanism and page-turn drag is locked out */
  activeMechanismDragId: string | null;
  /** Active camera push-in request, or null for default full-spread framing */
  cameraFocus: CameraFocusRequest | null;
  storySequenceCue: { spreadIndex: number } | null;
  characterCue: { spreadIndex: number; characterId: string } | null;

  openBook: () => Promise<void>;
  closeBook: (finish?: boolean) => void;
  loadBookshelf: () => Promise<void>;
  selectBook: (slug: string) => Promise<void>;
  setReadingMode: (mode: ReadingMode) => void;

  toggleMuted: () => void;
  setMuted: (muted: boolean) => void;

  setKaraokeState: (sentenceId: string | null, wordIndex: number | null) => void;
  setTimelineStatus: (status: TimelineRunnerStatus) => void;
  toggleAutoReadPause: () => void;
  replayCurrentSpread: () => void;
  requestSentencePlayback: () => void;
  requestWordPlayback: (word: string, wordIndex: number) => void;
  requestPromptReplay: () => void;

  showFloatingBadge: (badge: Omit<FloatingBadgeState, 'token'>) => void;
  clearFloatingBadge: () => void;

  submitTaskInteraction: (spreadIndex: number, event: TaskInteractionEvent) => 'success' | 'hint' | 'ignored';

  rewindMechanisms: () => void;
  setMechanismProgress: (mechanismId: string, progress: number) => void;
  toggleMechanismProgress: (mechanismId: string) => number;
  setActiveMechanismDrag: (mechanismId: string | null) => void;
  focusCameraOn: (request: CameraFocusRequest) => void;
  triggerStorySequence: (spreadIndex: number) => void;
  triggerCharacterState: (spreadIndex: number, characterId: string) => void;

  startNextTurn: () => void;
  startPrevTurn: () => void;
  turnTo: (index: number, gesture?: 'drag') => boolean;
  updateDragTurn: (progress: number) => void;
  cancelPageLoad: () => void;
  endDragTurn: (velocityHint?: number, cancel?: boolean) => void;
  stepTurnAnimation: (deltaSeconds: number, visibleProgress?: number) => void;
}

export function isTurning(s: ReaderStore) {
  return s.turnState.active || s.coverOpenProgress !== (s.isBookOpen ? 1 : 0);
}

const IDLE_TURN: PageTurnState = {
  active: false,
  toIndex: 0,
  progress: 0,
  targetProgress: 0,
  isDragging: false,
};

function openingPose(s: ReaderStore, index: number) {
  const mechanismProgress = { ...s.mechanismProgress };
  for (const m of s.manifest.spreads[index]!.mechanisms) delete mechanismProgress[m.id];
  return mechanismProgress;
}

export const useReaderStore = create<ReaderStore>((set, get) => ({
  manifest: pipsHoneyPicnicManifest,
  availableBooks: [BUNDLED_BOOK_ITEM],
  activeBookSlug: BUNDLED_BOOK_SLUG,
  isLoadingBook: false,
  failedBook: null,
  finished: false,
  isBookOpen: false,
  coverOpenProgress: 0,
  currentSpreadIndex: 0,
  turnState: IDLE_TURN,
  readingMode: 'interactive-task',
  selectedWordIndex: null,
  audioUnlocked: false,
  isMuted: false,
  activeSentenceId: null,
  activeWordIndex: null,
  timelineStatus: 'idle',
  autoReadPaused: false,
  replayToken: 0,
  sentencePlaybackRequest: 0,
  wordPlaybackRequest: null,
  promptReplayToken: 0,
  activeFloatingBadge: null,
  taskStateBySpread: {},
  mechanismProgress: {},
  savedPlayPose: null,
  activeMechanismDragId: null,
  cameraFocus: null,
  storySequenceCue: null,
  characterCue: null,

  openBook: async () => {
    const state = get();
    if (state.isBookOpen || state.coverOpenProgress > 0 || state.isLoadingBook) return;
    const { finished } = state;
    const currentSpreadIndex = finished ? 0 : state.currentSpreadIndex;
    const mixer = getAudioMixer();
    const audio = state.isMuted ? Promise.resolve(false) : mixer.unlock();
    set({
      mechanismProgress: finished
        ? {}
        : state.readingMode === 'auto-read'
          ? openingPose(state, currentSpreadIndex)
          : state.mechanismProgress,
      ...(finished ? { taskStateBySpread: {}, savedPlayPose: null, finished: false } : {}),
      currentSpreadIndex,
      isBookOpen: true,
      autoReadPaused: false,
    });
    const unlocked = await audio;
    if (unlocked) set({ audioUnlocked: true });
    if (get().isBookOpen && !get().isMuted) {
      mixer.playSfx('unfold');
      playBookBgm(get().manifest.id);
      const audioCfg = getBookStageModule(get().manifest.id)?.audio;
      if (audioCfg) {
        void mixer.loadAudioBuffer(audioCfg.sfxUrl);
        void mixer.loadAudioBuffer(audioCfg.voiceUrl);
      }
    }
  },

  closeBook: (finish = false) => {
    const state = get();
    if (
      !state.isBookOpen ||
      state.turnState.active ||
      state.coverOpenProgress < 1 ||
      state.activeMechanismDragId
    )
      return;
    const mixer = getAudioMixer();
    mixer.cancelSpeech();
    mixer.stopBgm();
    set({
      isBookOpen: false,
      finished: finish,
      sentencePlaybackRequest: 0,
      wordPlaybackRequest: null,
      promptReplayToken: 0,
      storySequenceCue: null,
      characterCue: null,
      turnState: IDLE_TURN,
      selectedWordIndex: null,
      activeSentenceId: null,
      activeWordIndex: null,
      timelineStatus: 'idle',
      autoReadPaused: false,
      activeFloatingBadge: null,
      activeMechanismDragId: null,
      cameraFocus: null,
    });
  },

  loadBookshelf: async () => {
    const books = await fetchBookshelfCatalog();
    set({ availableBooks: books.filter((b) => !b.summary) });
  },

  selectBook: async (slug) => {
    if (get().activeBookSlug === slug || get().isLoadingBook) return;
    set({ isLoadingBook: true, failedBook: null });
    try {
      const item = get().availableBooks.find((b) => b.slug === slug);
      const nextManifest = await loadBookManifestBySlug(slug, globalThis.fetch, item?.manifestPath);
      const mixer = getAudioMixer();
      mixer.cancelSpeech();
      mixer.stopBgm();
      syncBookMediaContext(nextManifest.id);
      syncBookUrlParam(slug);

      set({
        manifest: nextManifest,
        failedBook: null,
        finished: false,
        sentencePlaybackRequest: 0,
        wordPlaybackRequest: null,
        promptReplayToken: 0,
        storySequenceCue: null,
        characterCue: null,
        readingMode: nextManifest.supportedModes.includes(get().readingMode)
          ? get().readingMode
          : nextManifest.supportedModes[0]!,
        activeBookSlug: slug,
        isLoadingBook: false,
        isBookOpen: false,
        coverOpenProgress: 0,
        currentSpreadIndex: 0,
        turnState: IDLE_TURN,
        selectedWordIndex: null,
        activeSentenceId: null,
        activeWordIndex: null,
        timelineStatus: 'idle',
        autoReadPaused: false,
        activeFloatingBadge: null,
        taskStateBySpread: {},
        mechanismProgress: {},
        savedPlayPose: null,
        activeMechanismDragId: null,
        cameraFocus: null,
      });
    } catch {
      set({ isLoadingBook: false, failedBook: slug });
    }
  },

  setReadingMode: (mode) => {
    const state = get();
    if (mode === state.readingMode || !state.manifest.supportedModes.includes(mode)) return;
    const manual = state.readingMode === 'auto-read' ? (state.savedPlayPose ?? {}) : state.mechanismProgress;
    let mechanismProgress = manual;
    if (mode === 'auto-read') mechanismProgress = openingPose(state, state.currentSpreadIndex);
    if (mode === 'interactive-task') {
      // A prompt to open a flap must start with the flap closed, even if the
      // reader already discovered it in Point & Read. Keep earned stars and
      // unrelated pieces exactly where the reader left them.
      mechanismProgress = { ...manual };
      for (const spread of state.manifest.spreads) {
        if (!spread.interactiveTask || state.taskStateBySpread[spread.id]?.completed) continue;
        const targets = resolveTaskHintTargets(spread.interactiveTask, spread);
        for (const piece of spread.mechanisms)
          if (targets.includes(piece.id)) delete mechanismProgress[piece.id];
      }
    }
    const mixer = getAudioMixer();
    mixer.cancelSpeech();
    mixer.playSfx('tap-pop');
    set({
      readingMode: mode,
      characterCue: null,
      storySequenceCue: null,
      mechanismProgress,
      savedPlayPose: mode === 'auto-read' ? manual : null,
      cameraFocus: null,
      activeSentenceId: null,
      sentencePlaybackRequest: 0,
      wordPlaybackRequest: null,
      promptReplayToken: 0,
      selectedWordIndex: null,
      activeWordIndex: null,
      activeFloatingBadge: null,
      autoReadPaused: false,
      timelineStatus: 'idle',
    });
  },

  toggleMuted: () => get().setMuted(!get().isMuted),

  setMuted: (muted) => {
    const mixer = getAudioMixer();
    mixer.setMuted(muted);
    if (muted) mixer.stopBgm();
    else if (get().isBookOpen) {
      void mixer.unlock().then((ok) => {
        if (ok) set({ audioUnlocked: true });
        if (get().isBookOpen && !get().isMuted) {
          playBookBgm(get().manifest.id);
          const audioCfg = getBookStageModule(get().manifest.id)?.audio;
          if (audioCfg) {
            void mixer.loadAudioBuffer(audioCfg.sfxUrl);
            void mixer.loadAudioBuffer(audioCfg.voiceUrl);
          }
        }
      });
    }
    set({ isMuted: muted });
  },

  setKaraokeState: (sentenceId, wordIndex) => {
    set({ activeSentenceId: sentenceId, activeWordIndex: wordIndex });
  },

  setTimelineStatus: (status) => {
    set({ timelineStatus: status });
  },

  toggleAutoReadPause: () => {
    set((state) => ({ autoReadPaused: !state.autoReadPaused }));
  },

  replayCurrentSpread: () => {
    getAudioMixer().cancelSpeech();
    set((state) => ({
      autoReadPaused: false,
      activeWordIndex: null,
      selectedWordIndex: null,
      wordPlaybackRequest: null,
      replayToken: state.replayToken + 1,
    }));
  },

  requestSentencePlayback: () => {
    set((state) => ({
      activeFloatingBadge: null,
      selectedWordIndex: null,
      sentencePlaybackRequest: state.sentencePlaybackRequest + 1,
    }));
  },

  requestWordPlayback: (word, wordIndex) => {
    const s = get();
    if (
      s.readingMode === 'interactive-task' &&
      s.manifest.spreads[s.currentSpreadIndex]?.interactiveTask?.kind === 'find-word'
    ) {
      const result = s.submitTaskInteraction(s.currentSpreadIndex, { kind: 'tap-word', word });
      if (result !== 'ignored') {
        set({ activeFloatingBadge: null, selectedWordIndex: wordIndex });
        return;
      }
    }
    set((state) => ({
      autoReadPaused: state.readingMode === 'auto-read' || state.autoReadPaused,
      activeFloatingBadge: null,
      selectedWordIndex: wordIndex,
      wordPlaybackRequest: { word },
    }));
  },

  requestPromptReplay: () => {
    set((state) => ({
      activeFloatingBadge: null,
      promptReplayToken: state.promptReplayToken + 1,
    }));
  },

  showFloatingBadge: (badge) => {
    set((state) => ({
      activeFloatingBadge: {
        ...badge,
        token: (state.activeFloatingBadge?.token ?? 0) + 1,
      },
    }));
  },

  clearFloatingBadge: () => {
    set({ activeFloatingBadge: null });
  },

  submitTaskInteraction: (spreadIndex, event) => {
    const { manifest, readingMode, taskStateBySpread } = get();
    if (readingMode !== 'interactive-task') return 'ignored';
    const spread = manifest.spreads[spreadIndex];
    if (!spread?.interactiveTask) return 'ignored';

    const existing = taskStateBySpread[spread.id];
    const result = evaluateInteractiveTaskInteraction(
      spread.interactiveTask,
      event,
      spread,
      existing?.completed ?? false,
    );

    if (result.outcome === 'ignored') return 'ignored';

    const completed = result.outcome === 'success';
    const mixer = getAudioMixer();
    mixer.playSfx(completed ? 'sparkle' : 'hint');
    set((state) => ({
      taskStateBySpread: {
        ...state.taskStateBySpread,
        [spread.id]: { completed, feedbackMessage: result.message },
      },
      ...(completed
        ? { storySequenceCue: { spreadIndex } }
        : { promptReplayToken: state.promptReplayToken + 1 }),
    }));
    if (completed) void mixer.playSpeech({ text: result.message, rate: 0.96 });
    return result.outcome;
  },

  rewindMechanisms: () =>
    set((s) => ({
      mechanismProgress: openingPose(s, s.currentSpreadIndex),
      storySequenceCue: null,
      characterCue: null,
    })),
  setMechanismProgress: (mechanismId, progress) => {
    set((state) => ({
      mechanismProgress: {
        ...state.mechanismProgress,
        [mechanismId]: clamp01(progress),
      },
    }));
  },

  toggleMechanismProgress: (mechanismId) => {
    const current = get().mechanismProgress[mechanismId] ?? 0;
    const next = current > 0.5 ? 0 : 1;
    set((state) => ({
      mechanismProgress: {
        ...state.mechanismProgress,
        [mechanismId]: next,
      },
    }));
    return next;
  },

  setActiveMechanismDrag: (mechanismId) => {
    set({ activeMechanismDragId: mechanismId });
  },

  focusCameraOn: (request) => {
    set({ cameraFocus: request });
  },

  triggerStorySequence: (spreadIndex) => set({ storySequenceCue: { spreadIndex } }),
  triggerCharacterState: (spreadIndex, characterId) => set({ characterCue: { spreadIndex, characterId } }),

  startNextTurn: () => get().turnTo(get().currentSpreadIndex + 1),
  startPrevTurn: () => get().turnTo(get().currentSpreadIndex - 1),

  turnTo: (toIndex, gesture) => {
    const s = get();
    if (!s.isBookOpen || isTurning(s) || s.activeMechanismDragId) return false;
    if (
      !Number.isInteger(toIndex) ||
      toIndex < 0 ||
      toIndex >= s.manifest.spreads.length ||
      toIndex === s.currentSpreadIndex
    )
      return false;
    getAudioMixer().cancelSpeech();
    getAudioMixer().playSfx('edge');
    set({
      selectedWordIndex: null,
      sentencePlaybackRequest: 0,
      wordPlaybackRequest: null,
      promptReplayToken: 0,
      activeFloatingBadge: null,
      // Auto-Read can resume the same frame if a held leaf is released early.
      ...(s.readingMode === 'auto-read'
        ? {}
        : {
            activeSentenceId: null,
            activeWordIndex: null,
            timelineStatus: 'idle' as const,
          }),
      cameraFocus: null,
      storySequenceCue: null,
      characterCue: null,
      turnState: { active: true, toIndex, progress: 0, targetProgress: 1, isDragging: gesture === 'drag' },
    });
    return true;
  },

  updateDragTurn: (progress) => {
    const { turnState } = get();
    if (turnState.isDragging) set({ turnState: { ...turnState, progress: clamp01(progress) } });
  },

  endDragTurn: (velocity = 0, cancel = false) => {
    const { turnState } = get();
    if (!turnState.isDragging) return;
    const commit = !cancel && (turnState.progress > 0.34 || velocity > 0.35);
    set({ turnState: { ...turnState, isDragging: false, targetProgress: commit ? 1 : 0 } });
  },

  cancelPageLoad: () => {
    const s = get();
    if (s.turnState.active) {
      // After a failed automatic turn, stay here until the reader asks for
      // another try. Resume must still have a narration clock to start.
      const repeat = s.readingMode === 'auto-read' && s.timelineStatus === 'completed';
      set({
        turnState: IDLE_TURN,
        ...(repeat ? { autoReadPaused: true, replayToken: s.replayToken + 1 } : {}),
      });
    } else if (s.isBookOpen && s.coverOpenProgress === 0) {
      getAudioMixer().stopBgm();
      set({ isBookOpen: false });
    } else if (!s.isBookOpen && s.coverOpenProgress === 1) {
      set({ isBookOpen: true, finished: false });
      if (!s.isMuted) playBookBgm(s.manifest.id);
    }
  },

  stepTurnAnimation: (deltaSeconds, visibleProgress) => {
    const { isBookOpen, coverOpenProgress, turnState } = get();

    const desiredCover = isBookOpen ? 1 : 0;
    if (coverOpenProgress !== desiredCover) {
      const distance = desiredCover - coverOpenProgress;
      const step = deltaSeconds * 0.87;
      set({
        coverOpenProgress:
          Math.abs(distance) <= step + 0.002 ? desiredCover : coverOpenProgress + Math.sign(distance) * step,
      });
      return;
    }
    if (!turnState.active || turnState.isDragging) return;

    // A slow destination can leave the visible sheet behind the pointer.
    const start = visibleProgress ?? turnState.progress;
    const remaining = turnState.targetProgress - start;
    const step = deltaSeconds * 0.99;
    if (Math.abs(remaining) > step + 0.003) {
      set({ turnState: { ...turnState, progress: start + Math.sign(remaining) * step } });
    } else if (turnState.targetProgress === 0) {
      set({ turnState: IDLE_TURN });
    } else {
      const next = turnState.toIndex;
      set((state) => ({
        currentSpreadIndex: next,
        activeSentenceId: null,
        activeWordIndex: null,
        timelineStatus: 'idle',
        mechanismProgress:
          state.readingMode === 'auto-read' ? openingPose(state, next) : state.mechanismProgress,
        turnState: IDLE_TURN,
      }));
    }
  },
}));
