import { create } from 'zustand';
import type { BookManifest, ReadingMode } from '@paperstage/schema';
import { pipsHoneyPicnicManifest } from '../data/pipsHoneyPicnic.ts';
import { unlockWebAudio } from '../engine/audioUnlock.ts';
import type { CameraFocusRequest } from '../engine/camera/cameraRig.ts';
import { clamp01 } from '../engine/pageCurve.ts';
import { SlidingWindowManager, type EvictionEvent } from '../engine/slidingWindow.ts';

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

interface ReaderStore {
  manifest: BookManifest;
  isBookOpen: boolean;
  coverOpenProgress: number;
  currentSpreadIndex: number;
  turnState: PageTurnState;
  readingMode: ReadingMode;
  selectedWordIndex: number | null;
  audioUnlocked: boolean;
  windowManager: SlidingWindowManager;
  activeWindow: number[];
  evictionCount: number;
  lastEviction: EvictionEvent | null;

  /** Target interactProgress [0..1] per mechanism ID */
  mechanismProgress: Record<string, number>;
  /** When non-null, user is dragging an interactive mechanism and page-turn drag is locked out */
  activeMechanismDragId: string | null;
  /** Active camera push-in request, or null for default full-spread framing */
  cameraFocus: CameraFocusRequest | null;
  /** Incremented token to cue multi-character story choreography on a spread */
  storySequenceCue: { spreadIndex: number; token: number } | null;

  openBook: () => Promise<void>;
  closeBook: () => void;
  setCoverOpenProgress: (progress: number) => void;
  setReadingMode: (mode: ReadingMode) => void;
  setSelectedWordIndex: (index: number | null) => void;

  setMechanismProgress: (mechanismId: string, progress: number) => void;
  toggleMechanismProgress: (mechanismId: string) => number;
  setActiveMechanismDrag: (mechanismId: string | null) => void;
  focusCameraOn: (request: CameraFocusRequest) => void;
  resetCameraFocus: () => void;
  triggerStorySequence: (spreadIndex: number) => void;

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
  isBookOpen: false,
  coverOpenProgress: 0,
  currentSpreadIndex: 0,
  turnState: IDLE_TURN,
  readingMode: 'auto-read',
  selectedWordIndex: null,
  audioUnlocked: false,
  windowManager: initialWindowManager,
  activeWindow: initialWindowManager.getActiveWindow(),
  evictionCount: 0,
  lastEviction: null,
  mechanismProgress: {},
  activeMechanismDragId: null,
  cameraFocus: null,
  storySequenceCue: null,

  openBook: async () => {
    const unlocked = await unlockWebAudio();
    const { windowManager, currentSpreadIndex } = get();
    const evictions = windowManager.setCurrentSpread(currentSpreadIndex);
    set((state) => ({
      isBookOpen: true,
      audioUnlocked: unlocked || state.audioUnlocked,
      activeWindow: windowManager.getActiveWindow(),
      evictionCount: state.evictionCount + evictions.length,
      lastEviction: evictions.at(-1) ?? state.lastEviction,
    }));
  },

  closeBook: () => {
    const { windowManager } = get();
    const evictions = windowManager.setCurrentSpread(-1);
    set((state) => ({
      isBookOpen: false,
      turnState: IDLE_TURN,
      selectedWordIndex: null,
      activeMechanismDragId: null,
      cameraFocus: null,
      activeWindow: windowManager.getActiveWindow(),
      evictionCount: state.evictionCount + evictions.length,
      lastEviction: evictions.at(-1) ?? state.lastEviction,
    }));
  },

  setCoverOpenProgress: (progress) => {
    set({ coverOpenProgress: clamp01(progress) });
  },

  setReadingMode: (mode) => {
    set({ readingMode: mode, selectedWordIndex: null });
  },

  setSelectedWordIndex: (index) => {
    set({ selectedWordIndex: index });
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

  startNextTurn: () => {
    const { isBookOpen, currentSpreadIndex, manifest, turnState } = get();
    if (!isBookOpen || turnState.active) return;
    if (currentSpreadIndex >= manifest.spreads.length - 1) return;

    set({
      selectedWordIndex: null,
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

    set({
      selectedWordIndex: null,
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
    const evictions = windowManager.setCurrentSpread(clamped);
    set((state) => ({
      isBookOpen: true,
      coverOpenProgress: 1,
      currentSpreadIndex: clamped,
      turnState: IDLE_TURN,
      selectedWordIndex: null,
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
      set({
        selectedWordIndex: null,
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
    set({
      selectedWordIndex: null,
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
