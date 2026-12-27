import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isTurning, useReaderStore as store } from '../useReaderStore.ts';

describe('Turning paper in either direction', () => {
  const initial = store.getInitialState();
  beforeEach(() => store.setState({ isBookOpen: true, coverOpenProgress: 1, currentSpreadIndex: 3 }));
  afterEach(() => store.setState(initial, true));

  it.each([2, 4])('releases toward spread index %i with the same travel and momentum', (index) => {
    const s = store.getState();
    expect(s.turnTo(index, 'drag')).toBe(true);
    s.updateDragTurn(0.2);
    s.endDragTurn();
    s.stepTurnAnimation(0.1);
    expect(store.getState().turnState.progress).toBeCloseTo(0.101);
    s.stepTurnAnimation(1);
    expect(store.getState().currentSpreadIndex).toBe(3);
    expect(isTurning(store.getState())).toBe(false);

    s.turnTo(index, 'drag');
    s.updateDragTurn(0.2);
    s.endDragTurn(0.5);
    s.stepTurnAnimation(0.1);
    expect(store.getState().turnState.progress).toBeCloseTo(0.299);
    s.stepTurnAnimation(1);
    expect(store.getState().currentSpreadIndex).toBe(index);
  });

  it('does not commit a cancelled drag even after the halfway point', () => {
    const s = store.getState();
    s.turnTo(2, 'drag');
    s.updateDragTurn(0.89);
    s.endDragTurn(0.9, true);
    s.stepTurnAnimation(1);
    expect(store.getState().currentSpreadIndex).toBe(3);
    expect(isTurning(store.getState())).toBe(false);
  });

  it('jumps to the requested page without staging a drag through a neighbour', () => {
    const s = store.getState();
    const changes: number[] = [];
    const stop = store.subscribe((state) => changes.push(state.turnState.toIndex));
    try {
      expect(s.turnTo(3)).toBe(false);
      expect(s.turnTo(-1)).toBe(false);
      expect(s.turnTo(s.manifest.spreads.length)).toBe(false);
      expect(s.turnTo(8)).toBe(true);
      expect(s.turnTo(0)).toBe(false);
      expect(changes).toEqual([8]);
      expect(store.getState().turnState.isDragging).toBe(false);
      s.stepTurnAnimation(2);
      expect(store.getState().currentSpreadIndex).toBe(8);
    } finally {
      stop();
    }
  });
});
