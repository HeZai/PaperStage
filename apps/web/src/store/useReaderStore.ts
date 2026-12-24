import { create } from 'zustand';
import type {
  BookManifest,
  CharacterStateName,
  ReadingMode,
} from '@paperstage/schema';
import {
  BUNDLED_BOOK_ITEM,
  BUNDLED_BOOK_SLUG,
  fetchBookshelfCatalog,
  loadBookManifestBySlug,
  type BookshelfBookItem,
} from '../data/bookLoader.ts';
import { pipsHoneyPicnicManifest } from '../data/pipsHoneyPicnic.ts';
import { getAudioMixer } from '../engine/audio/index.ts';
import type { CameraFocusRequest } from '../engine/camera/cameraRig.ts';
import { clamp01 } from '../engine/pageCurve.ts';
import {
  evaluateInteractiveTaskInteraction,
  type TaskInteractionEvent,
} from '../engine/readingModes/index.ts';
import { SlidingWindowManager, type EvictionEvent } from '../engine/slidingWindow.ts';
import type { TimelineRunnerStatus } from '../engine/timeline/index.ts';

export interface PageTurnState {
  active: boolean;
  direction: 'forward' | 'backward';
  fromIndex: number;
  toIndex: number;
  /** Visual leaf angle progress: 0 = flat on right page, 1 = flat on left page */
  progress: number;
  targetProgress: number;
  isDragging: boolean;
}

export interface FloatingBadgeState {
  id: string;
  title: string;
  subtitle?: string;
  kind: 'vocab' | 'dialogue';
  token: number;
}

export interface SpreadTaskProgress {
  completed: boolean;
  attempts: number;
  feedbackKind: 'none' | 'success' | 'hint';
  feedbackMessage: string;
  hintTargetIds: string[];
  celebrationToken: number;
}

export interface CharacterStateCue {
  spreadIndex: number;
  characterId: string;
  state: CharacterStateName;
  token: number;
}

interface ReaderStore {
  manifest: BookManifest;
  availableBooks: BookshelfBookItem[];
  activeBookSlug: string;
  isLoadingBook: boolean;
  isBookOpen: boolean;
  coverOpenProgress: number;
  currentSpreadIndex: number;
  turnState: PageTurnState;
  readingMode: ReadingMode;
  selectedWordIndex: number | null;
  audioUnlocked: boolean;
  isMuted: boolean;
  windowManager: SlidingWindowManager;
  activeWindow: number[];
  evictionCount: number;
  lastEviction: EvictionEvent | null;

  /** Word-level karaoke & timeline playback state */
  activeSentenceId: string | null;
  activeWordIndex: number | null;
  timelineStatus: TimelineRunnerStatus;
  autoReadPaused: boolean;
  replayToken: number;
  sentencePlaybackRequest: { sentenceId: string; token: number } | null;
  wordPlaybackRequest: { word: string; wordIndex: number; token: number } | null;
  promptReplayToken: number;

  /** Floating vocabulary / character dialogue pill */
  activeFloatingBadge: FloatingBadgeState | null;

  /** Per-spread interactive task completion & gentle hint state */
  taskStateBySpread: Record<string, SpreadTaskProgress>;

  /** Target interactProgress [0..1] per mechanism ID */
  mechanismProgress: Record<string, number>;
  /** When non-null, user is dragging an interactive mechanism and page-turn drag is locked out */
  activeMechanismDragId: string | null;
  /** Active camera push-in request, or null for default full-spread framing */
  cameraFocus: CameraFocusRequest | null;
  /** Incremented token to cue multi-character story choreography on a spread */
  storySequenceCue: { spreadIndex: number; token: number } | null;
  /** Incremented token to cue an individual character state from SpreadTimeline */
  characterCue: CharacterStateCue | null;

  openBook: () => Promise<void>;
  closeBook: () => void;
  loadBookshelf: () => Promise<void>;
  selectBook: (slug: string) => Promise<void>;
  setCoverOpenProgress: (progress: number) => void;
  setReadingMode: (mode: ReadingMode) => void;
  setSelectedWordIndex: (index: number | null) => void;

  toggleMuted: () => void;
  setMuted: (muted: boolean) => void;

  setKaraokeState: (sentenceId: string | null, wordIndex: number | null) => void;
  setTimelineStatus: (status: TimelineRunnerStatus) => void;
  toggleAutoReadPause: () => void;
  setAutoReadPaused: (paused: boolean) => void;
  replayCurrentSpread: () => void;
  requestSentencePlayback: (sentenceId: string) => void;
  requestWordPlayback: (word: string, wordIndex: number) => void;
  requestPromptReplay: () => void;

  showFloatingBadge: (badge: Omit<FloatingBadgeState, 'token'>) => void;
  clearFloatingBadge: () => void;

  submitTaskInteraction: (spreadIndex: number, event: TaskInteractionEvent) => 'success' | 'hint' | 'ignored';
  clearTaskHint: (spreadId: string) => void;

  setMechanismProgress: (mechanismId: string, progress: number) => void;
  toggleMechanismProgress: (mechanismId: string) => number;
  setActiveMechanismDrag: (mechanismId: string | null) => void;
  focusCameraOn: (request: CameraFocusRequest) => void;
  resetCameraFocus: () => void;
  triggerStorySequence: (spreadIndex: number) => void;
  triggerCharacterState: (spreadIndex: number, characterId: string, state: CharacterStateName) => void;

  startNextTurn: () => void;
  startPrevTurn: () => void;
  jumpToSpread: (index: number) => void;

  beginDragTurn: (direction: 'forward' | 'backward') => boolean;
  updateDragTurn: (progress: number) => void;
  endDragTurn: (velocityHint?: number) => void;
  stepTurnAnimation: (deltaSeconds: number) => void;
}

const IDLE_TURN: PageTurnState = {
  active: false,
  direction: 'forward',
  fromIndex: 0,
  toIndex: 0,
  progress: 0,
  targetProgress: 0,
  isDragging: false,
};

const initialWindowManager = new SlidingWindowManager(
  pipsHoneyPicnicManifest.spreads.length,
  -1,
);

export const useReaderStore = create<ReaderStore>((set, get) => ({
  manifest: pipsHoneyPicnicManifest,
  availableBooks: [BUNDLED_BOOK_ITEM],
  activeBookSlug: BUNDLED_BOOK_SLUG,
  isLoadingBook: false,
  isBookOpen: false,
  coverOpenProgress: 0,
  currentSpreadIndex: 0,
  turnState: IDLE_TURN,
  readingMode: 'auto-read',
  selectedWordIndex: null,
  audioUnlocked: false,
  isMuted: false,
  windowManager: initialWindowManager,
  activeWindow: initialWindowManager.getActiveWindow(),
  evictionCount: 0,
  lastEviction: null,
  activeSentenceId: null,
  activeWordIndex: null,
  timelineStatus: 'idle',
  autoReadPaused: false,
  replayToken: 0,
  sentencePlaybackRequest: null,
  wordPlaybackRequest: null,
  promptReplayToken: 0,
  activeFloatingBadge: null,
  taskStateBySpread: {},
  mechanismProgress: {},
  activeMechanismDragId: null,
  cameraFocus: null,
  storySequenceCue: null,
  characterCue: null,

  openBook: async () => {
    const mixer = getAudioMixer();
    const unlocked = await mixer.unlock();
    mixer.playSfx('unfold');
    if (!get().isMuted) {
      mixer.startBgm();
    }
    const { windowManager, currentSpreadIndex } = get();
    const evictions = windowManager.setCurrentSpread(currentSpreadIndex);
    set((state) => ({
      isBookOpen: true,
      audioUnlocked: unlocked || state.audioUnlocked,
      autoReadPaused: false,
      activeWindow: windowManager.getActiveWindow(),
      evictionCount: state.evictionCount + evictions.length,
      lastEviction: evictions.at(-1) ?? state.lastEviction,
    }));
  },

  closeBook: () => {
    const mixer = getAudioMixer();
    mixer.cancelSpeech();
    mixer.stopBgm();
    const { windowManager } = get();
    const evictions = windowManager.setCurrentSpread(-1);
    set((state) => ({
      isBookOpen: false,
      turnState: IDLE_TURN,
      selectedWordIndex: null,
      activeSentenceId: null,
      activeWordIndex: null,
      timelineStatus: 'idle',
      autoReadPaused: false,
      activeFloatingBadge: null,
      activeMechanismDragId: null,
      cameraFocus: null,
      activeWindow: windowManager.getActiveWindow(),
      evictionCount: state.evictionCount + evictions.length,
      lastEviction: evictions.at(-1) ?? state.lastEviction,
    }));
  },

  loadBookshelf: async () => {
    const books = await fetchBookshelfCatalog();
    set({ availableBooks: books });
  },

  selectBook: async (slug) => {
    if (get().activeBookSlug === slug) return;
    set({ isLoadingBook: true });
    try {
      const nextManifest = await loadBookManifestBySlug(slug);
      const mixer = getAudioMixer();
      mixer.cancelSpeech();
      mixer.stopBgm();
      const nextWindowManager = new SlidingWindowManager(
        nextManifest.spreads.length,
        -1,
      );
      set({
        manifest: nextManifest,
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
        activeMechanismDragId: null,
        cameraFocus: null,
        windowManager: nextWindowManager,
        activeWindow: nextWindowManager.getActiveWindow(),
      });
    } catch {
      set({ isLoadingBook: false });
    }
  },

  setCoverOpenProgress: (progress) => {
    set({ coverOpenProgress: clamp01(progress) });
  },

  setReadingMode: (mode) => {
    const mixer = getAudioMixer();
    mixer.cancelSpeech();
    mixer.playSfx('tap-pop');
    set({
      readingMode: mode,
      selectedWordIndex: null,
      activeWordIndex: null,
      activeFloatingBadge: null,
      autoReadPaused: false,
      timelineStatus: 'idle',
    });
  },

  setSelectedWordIndex: (index) => {
    set({ selectedWordIndex: index });
  },

  toggleMuted: () => {
    const nextMuted = getAudioMixer().toggleMuted();
    set({ isMuted: nextMuted });
  },

  setMuted: (muted) => {
    getAudioMixer().setMuted(muted);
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

  setAutoReadPaused: (paused) => {
    set({ autoReadPaused: paused });
  },

  replayCurrentSpread: () => {
    getAudioMixer().cancelSpeech();
    set((state) => ({
      autoReadPaused: false,
      activeWordIndex: null,
      replayToken: state.replayToken + 1,
    }));
  },

  requestSentencePlayback: (sentenceId) => {
    set((state) => ({
      selectedWordIndex: null,
      sentencePlaybackRequest: {
        sentenceId,
        token: (state.sentencePlaybackRequest?.token ?? 0) + 1,
      },
    }));
  },

  requestWordPlayback: (word, wordIndex) => {
    set((state) => ({
      selectedWordIndex: wordIndex,
      wordPlaybackRequest: {
        word,
        wordIndex,
        token: (state.wordPlaybackRequest?.token ?? 0) + 1,
      },
    }));
  },

  requestPromptReplay: () => {
    set((state) => ({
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

    if (result.outcome === 'ignored') {
      return 'ignored';
    }

    const mixer = getAudioMixer();
    if (result.outcome === 'success') {
      mixer.playSfx('sparkle');
      set((state) => ({
        taskStateBySpread: {
          ...state.taskStateBySpread,
          [spread.id]: {
            completed: true,
            attempts: (existing?.attempts ?? 0) + 1,
            feedbackKind: 'success',
            feedbackMessage: result.message,
            hintTargetIds: [],
            celebrationToken: (existing?.celebrationToken ?? 0) + 1,
          },
        },
        storySequenceCue: {
          spreadIndex,
          token: (state.storySequenceCue?.token ?? 0) + 1,
        },
      }));
      void mixer.playSpeech({
        text: result.message,
        rate: 0.96,
      });
      return 'success';
    }

    // Wrong tap (zero frustration): gentle golden pulse + hint chime + replay English prompt
    mixer.playSfx('hint');
    set((state) => ({
      taskStateBySpread: {
        ...state.taskStateBySpread,
        [spread.id]: {
          completed: false,
          attempts: (existing?.attempts ?? 0) + 1,
          feedbackKind: 'hint',
          feedbackMessage: result.message,
          hintTargetIds: result.hintTargetIds,
          celebrationToken: existing?.celebrationToken ?? 0,
        },
      },
      promptReplayToken: state.promptReplayToken + 1,
    }));
    return 'hint';
  },

  clearTaskHint: (spreadId) => {
    set((state) => {
      const existing = state.taskStateBySpread[spreadId];
      if (!existing || existing.completed) return state;
      return {
        taskStateBySpread: {
          ...state.taskStateBySpread,
          [spreadId]: {
            ...existing,
            feedbackKind: 'none',
            hintTargetIds: [],
          },
        },
      };
    });
  },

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

  resetCameraFocus: () => {
    set({ cameraFocus: null });
  },

  triggerStorySequence: (spreadIndex) => {
    set((state) => ({
      storySequenceCue: {
        spreadIndex,
        token: (state.storySequenceCue?.token ?? 0) + 1,
      },
    }));
  },

  triggerCharacterState: (spreadIndex, characterId, stateName) => {
    set((state) => ({
      characterCue: {
        spreadIndex,
        characterId,
        state: stateName,
        token: (state.characterCue?.token ?? 0) + 1,
      },
    }));
  },

  startNextTurn: () => {
    const { isBookOpen, currentSpreadIndex, manifest, turnState } = get();
    if (!isBookOpen || turnState.active) return;
    if (currentSpreadIndex >= manifest.spreads.length - 1) return;

    const mixer = getAudioMixer();
    mixer.cancelSpeech();
    mixer.playSfx('page-turn');

    set({
      selectedWordIndex: null,
      activeWordIndex: null,
      activeFloatingBadge: null,
      timelineStatus: 'idle',
      cameraFocus: null,
      activeMechanismDragId: null,
      turnState: {
        active: true,
        direction: 'forward',
        fromIndex: currentSpreadIndex,
        toIndex: currentSpreadIndex + 1,
        progress: 0,
        targetProgress: 1,
        isDragging: false,
      },
    });
  },

  startPrevTurn: () => {
    const { isBookOpen, currentSpreadIndex, turnState } = get();
    if (!isBookOpen || turnState.active) return;
    if (currentSpreadIndex <= 0) return;

    const mixer = getAudioMixer();
    mixer.cancelSpeech();
    mixer.playSfx('page-turn');

    set({
      selectedWordIndex: null,
      activeWordIndex: null,
      activeFloatingBadge: null,
      timelineStatus: 'idle',
      cameraFocus: null,
      activeMechanismDragId: null,
      turnState: {
        active: true,
        direction: 'backward',
        fromIndex: currentSpreadIndex,
        toIndex: currentSpreadIndex - 1,
        progress: 1,
        targetProgress: 0,
        isDragging: false,
      },
    });
  },

  jumpToSpread: (index) => {
    const { manifest, windowManager } = get();
    const clamped = Math.max(0, Math.min(manifest.spreads.length - 1, index));
    const mixer = getAudioMixer();
    mixer.cancelSpeech();
    mixer.playSfx('page-turn');
    const evictions = windowManager.setCurrentSpread(clamped);
    set((state) => ({
      isBookOpen: true,
      coverOpenProgress: 1,
      currentSpreadIndex: clamped,
      turnState: IDLE_TURN,
      selectedWordIndex: null,
      activeWordIndex: null,
      activeFloatingBadge: null,
      timelineStatus: 'idle',
      cameraFocus: null,
      activeMechanismDragId: null,
      activeWindow: windowManager.getActiveWindow(),
      evictionCount: state.evictionCount + evictions.length,
      lastEviction: evictions.at(-1) ?? state.lastEviction,
    }));
  },

  beginDragTurn: (direction) => {
    const { isBookOpen, currentSpreadIndex, manifest, turnState, activeMechanismDragId } = get();
    if (!isBookOpen || turnState.active || activeMechanismDragId !== null) return false;

    if (direction === 'forward') {
      if (currentSpreadIndex >= manifest.spreads.length - 1) return false;
      getAudioMixer().cancelSpeech();
      set({
        selectedWordIndex: null,
        activeWordIndex: null,
        activeFloatingBadge: null,
        turnState: {
          active: true,
          direction: 'forward',
          fromIndex: currentSpreadIndex,
          toIndex: currentSpreadIndex + 1,
          progress: 0.01,
          targetProgress: 0.01,
          isDragging: true,
        },
      });
      return true;
    }

    if (currentSpreadIndex <= 0) return false;
    getAudioMixer().cancelSpeech();
    set({
      selectedWordIndex: null,
      activeWordIndex: null,
      activeFloatingBadge: null,
      turnState: {
        active: true,
        direction: 'backward',
        fromIndex: currentSpreadIndex,
        toIndex: currentSpreadIndex - 1,
        progress: 0.99,
        targetProgress: 0.99,
        isDragging: true,
      },
    });
    return true;
  },

  updateDragTurn: (progress) => {
    const { turnState } = get();
    if (!turnState.active || !turnState.isDragging) return;
    const p = clamp01(progress);
    set({
      turnState: {
        ...turnState,
        progress: p,
        targetProgress: p,
      },
    });
  },

  endDragTurn: (velocityHint = 0) => {
    const { turnState } = get();
    if (!turnState.active || !turnState.isDragging) return;

    const shouldComplete =
      turnState.direction === 'forward'
        ? turnState.progress > 0.34 || velocityHint > 0.35
        : turnState.progress < 0.66 || velocityHint < -0.35;

    if (shouldComplete) {
      getAudioMixer().playSfx('page-turn');
    }

    const targetProgress =
      turnState.direction === 'forward'
        ? shouldComplete
          ? 1
          : 0
        : shouldComplete
          ? 0
          : 1;

    set({
      turnState: {
        ...turnState,
        isDragging: false,
        targetProgress,
      },
    });
  },

  stepTurnAnimation: (deltaSeconds) => {
    const { isBookOpen, coverOpenProgress, turnState, windowManager } = get();

    // Animate cover opening/closing smoothly
    const desiredCover = isBookOpen ? 1 : 0;
    if (Math.abs(coverOpenProgress - desiredCover) > 0.002) {
      const speed = 2.6;
      const step = Math.sign(desiredCover - coverOpenProgress) * Math.min(Math.abs(desiredCover - coverOpenProgress), deltaSeconds * speed);
      set({ coverOpenProgress: clamp01(coverOpenProgress + step) });
    } else if (coverOpenProgress !== desiredCover) {
      set({ coverOpenProgress: desiredCover });
    }

    if (!turnState.active || turnState.isDragging) return;

    const diff = turnState.targetProgress - turnState.progress;
    const speed = 2.15;
    const step = Math.sign(diff) * Math.min(Math.abs(diff), deltaSeconds * speed);
    const nextProgress = clamp01(turnState.progress + step);

    if (Math.abs(turnState.targetProgress - nextProgress) <= 0.003) {
      const completedForward =
        turnState.direction === 'forward' && turnState.targetProgress === 1;
      const completedBackward =
        turnState.direction === 'backward' && turnState.targetProgress === 0;

      if (completedForward || completedBackward) {
        const nextIndex = turnState.toIndex;
        const evictions = windowManager.setCurrentSpread(nextIndex);
        getAudioMixer().playSfx('unfold');
        set((state) => ({
          currentSpreadIndex: nextIndex,
          turnState: IDLE_TURN,
          activeWindow: windowManager.getActiveWindow(),
          evictionCount: state.evictionCount + evictions.length,
          lastEviction: evictions.at(-1) ?? state.lastEviction,
        }));
      } else {
        // Snapped back to original spread
        set({ turnState: IDLE_TURN });
      }
      return;
    }

    set({
      turnState: {
        ...turnState,
        progress: nextProgress,
      },
    });
  },
}));
