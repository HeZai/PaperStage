import { useRef, type RefObject, type PointerEvent } from 'react';
import { useReaderStore } from '../store/useReaderStore.ts';
import { activate, dragProgress } from '../engine/paper/actions.ts';
import type { Handle } from '../engine/paper/diorama.ts';
import type { Theatre } from '../engine/paper/theatre.ts';

type Contact = PointerEvent<HTMLDivElement>;
interface Gesture {
  pointerId: number;
  button?: HTMLElement;
  handle?: Handle;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  vx: number;
  start: number;
  previous: number;
  angle: number;
  sweep: number;
  centerX: number;
  centerY: number;
  mode: 'tap' | 'piece' | 'turn' | 'cancelled';
}

export function usePaperGestures(runtime: RefObject<Theatre | null>) {
  const active = useRef<Gesture | null>(null);
  const interrupted = useRef<{ id: string; index: number; x: number; y: number; time: number } | null>(null);

  function start(e: Contact) {
    const theatre = runtime.current,
      set = theatre?.current;
    if (!theatre || !set || !e.isPrimary || e.button !== 0 || active.current) return;
    const button = (e.target as Element).closest<HTMLElement>('[data-piece]');
    const last = interrupted.current;
    interrupted.current = null;
    // If a system cancellation interrupts a pull, the handle may still be
    // springing back or a character may be crossing its original position.
    const regrab =
      last &&
      e.timeStamp - last.time < 430 &&
      set.index === last.index &&
      set.handles.has(last.id) &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < 22;
    const handle = regrab
      ? set.handles.get(last.id)
      : button
        ? set.handles.get(button.dataset.piece!)
        : theatre.hit(e.clientX, e.clientY);
    const { x: cx, y: cy } = handle ? theatre.projectedCenter(handle) : { x: e.clientX, y: e.clientY };
    const pressed = handle
      ? [...e.currentTarget.querySelectorAll<HTMLElement>('[data-piece]')].find(
          (piece) => piece.dataset.piece === handle.id,
        )
      : undefined;
    if (pressed) pressed.dataset.held = 'true';
    const store = useReaderStore.getState();
    const previous = handle?.mechanism ? (store.mechanismProgress[handle.mechanism.id] ?? 0) : 0;
    active.current = {
      pointerId: e.pointerId,
      handle,
      button: pressed,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      vx: 0,
      start: previous,
      previous,
      angle: Math.atan2(e.clientY - cy, e.clientX - cx),
      sweep: 0,
      centerX: cx,
      centerY: cy,
      mode: 'tap',
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function move(e: Contact) {
    const r = runtime.current;
    if (!r) return;
    const drag = active.current;
    if (!drag) {
      if (e.pointerType === 'mouse') {
        const bounds = e.currentTarget.getBoundingClientRect();
        r.pointer.set(
          ((e.clientX - bounds.left) / bounds.width) * 2 - 1,
          ((e.clientY - bounds.top) / bounds.height) * 2 - 1,
        );
        e.currentTarget.style.cursor = r.hit(e.clientX, e.clientY) ? 'pointer' : 'grab';
      }
      return;
    }
    if (drag.pointerId !== e.pointerId || drag.mode === 'cancelled') return;
    const dx = e.clientX - drag.startX,
      dy = e.clientY - drag.startY;
    const s = useReaderStore.getState();
    if (drag.mode === 'tap' && Math.hypot(dx, dy) > 8) {
      if (drag.handle?.mechanism && r.current && !s.turnState.active) {
        const id = drag.handle.mechanism.id;
        drag.mode = 'piece';
        drag.start = r.current.progress(id);
        s.setActiveMechanismDrag(id);
      } else if (
        Math.abs(dx) > Math.abs(dy) * 1.2 &&
        s.turnTo(s.currentSpreadIndex + (dx < 0 ? 1 : -1), 'drag')
      )
        drag.mode = 'turn';
      else drag.mode = 'cancelled';
      if (drag.button && drag.mode !== 'piece') delete drag.button.dataset.held;
    }
    if (drag.mode === 'turn') {
      const turn = useReaderStore.getState().turnState;
      const direction = turn.toIndex > s.currentSpreadIndex ? -1 : 1;
      const length = Math.max(170, r.width * 0.47);
      s.updateDragTurn((direction * dx) / length);
      const dt = e.timeStamp - drag.lastTime;
      drag.vx = (direction * (e.clientX - drag.lastX)) / Math.max(8, dt);
      drag.lastTime = e.timeStamp;
      drag.lastX = e.clientX;
    }
    if (drag.mode === 'piece') {
      const handle = drag.handle!,
        m = handle.mechanism!;
      const theta = Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX);
      const change = theta - drag.angle;
      const rim = Math.hypot(drag.startX - drag.centerX, drag.startY - drag.centerY) > 11;
      if (rim && Math.hypot(e.clientX - drag.centerX, e.clientY - drag.centerY) > 5) {
        drag.sweep += Math.atan2(Math.sin(change), Math.cos(change));
      }
      drag.angle = theta;
      const travel = m.type === 'pull-tab' ? m.travelDistance : 0.71;
      const px = Math.max(48, r.unit * travel);
      s.setMechanismProgress(
        m.id,
        dragProgress(handle, drag.start, dx, dy, rim ? drag.sweep : undefined, px, drag.previous),
      );
    }
  }

  function end(e: Contact, cancel = false) {
    const drag = active.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    active.current = null;
    if (drag.button) delete drag.button.dataset.held;
    const s = useReaderStore.getState();
    const set = runtime.current?.current,
      handle = drag.handle;
    if (s.activeMechanismDragId) s.setActiveMechanismDrag(null);
    if (drag.mode === 'turn') {
      s.endDragTurn(e.timeStamp - drag.lastTime < 90 ? drag.vx : 0, cancel);
    } else if (handle && set && set.handles.get(handle.id) === handle) {
      if (cancel && handle.mechanism && drag.mode === 'piece') {
        interrupted.current = {
          id: handle.id,
          index: set.index,
          x: drag.startX,
          y: drag.startY,
          time: e.timeStamp,
        };
        s.setMechanismProgress(handle.mechanism.id, drag.previous);
      } else if (!cancel && drag.mode === 'piece')
        activate(set, handle, s.mechanismProgress[handle.mechanism!.id]);
      else if (!cancel && drag.mode === 'tap') activate(set, handle);
    } else if (!cancel && drag.mode === 'tap' && set?.index === -1) {
      const bounds = e.currentTarget.getBoundingClientRect();
      const y = (e.clientY - bounds.top) / bounds.height;
      if (y > 0.2 && y < 0.82) void s.openBook();
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
  return {
    onPointerDown: start,
    onPointerMove: move,
    onPointerLeave: () => runtime.current?.pointer.set(0, 0),
    onPointerUp: (e: Contact) => end(e),
    onPointerCancel: (e: Contact) => end(e, true),
    onLostPointerCapture: (e: Contact) => end(e, true),
  };
}
