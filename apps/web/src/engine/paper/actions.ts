import { getAudioMixer } from '../audio/index.ts';
import { wordTrack } from '../audio/voice.ts';
import { getCharacterDialogue, type TaskInteractionEvent } from '../readingModes/index.ts';
import { useReaderStore } from '../../store/useReaderStore.ts';
import type { Diorama, Handle } from './diorama.ts';
import { clamp01 } from '../pageCurve.ts';

export function isTaskTarget(set: Diorama, handle: Handle) {
  const ids = set.spread?.interactiveTask?.targetIds;
  return !!ids?.some((id) =>
    [handle.id, handle.character?.id, handle.hotspot?.id, handle.mechanism?.id].includes(id),
  );
}

export function dragProgress(
  handle: Handle,
  start: number,
  dx: number,
  dy: number,
  angle: number | undefined,
  pixels: number,
  latched = start,
) {
  const mech = handle.mechanism;
  if (!mech) return start;
  if (mech.type === 'wheel') {
    // Centre grabs use linear travel. Rim grabs track the unwrapped angle,
    // including counter-clockwise turns across the zero detent.
    const turn = angle === undefined ? (Math.abs(dx) > Math.abs(dy) ? dx : dy) / pixels : angle / Math.PI;
    if (handle.halfTurn) {
      const delta = latched <= 0.01 ? Math.abs(turn) : latched >= 0.99 ? -Math.abs(turn) : turn;
      return clamp01(start + delta);
    }
    const value = start + turn / 2;
    return value - Math.floor(value);
  }
  if (mech.type === 'pull-tab') {
    const offset = { up: -dy, down: dy, right: dx, left: -dx }[mech.direction];
    return clamp01(start + offset / pixels);
  }
  if (mech.type === 'flap') {
    const offset = { top: -dy, bottom: dy, left: -dx, right: dx }[mech.hingeEdge];
    const travel = Math.max(Math.abs(dx), Math.abs(dy));
    return clamp01(start + (latched < 0.03 ? travel : latched > 0.97 ? -travel : offset) / pixels);
  }
  return clamp01(start + (Math.abs(dy) > Math.abs(dx) ? -dy : dx) / pixels);
}

function nextValue(handle: Handle, released?: number) {
  const m = handle.mechanism!;
  const s = useReaderStore.getState();
  const current = s.mechanismProgress[m.id] ?? 0;
  if (m.type === 'wheel' && !handle.halfTurn) {
    const n = m.segments;
    const stop = Math.round((released ?? current) * n) + (released === undefined ? 1 : 0);
    return (stop % n) / n;
  }
  if (released !== undefined) return released >= 0.5 ? 1 : 0;
  return current > 0.5 ? 0 : 1;
}

/** All ways to touch a piece (pointer, keyboard, tap assistance) share one completion path. */
export function activate(set: Diorama, handle: Handle, released?: number) {
  const s = useReaderStore.getState();
  if (
    s.turnState.active ||
    (set.index === -1 ? s.isBookOpen : !s.isBookOpen || set.index !== s.currentSpreadIndex)
  )
    return;
  const { mechanism, character, hotspot, id, link } = handle;
  const mixer = getAudioMixer();
  set.kick(id);
  if (!set.spread) {
    void mixer.unlock().then(() => mixer.playSfx(id === 'buzzy' ? 'sparkle' : 'hop'));
    return;
  }
  let event: TaskInteractionEvent | undefined;
  if (mechanism) {
    const value = nextValue(handle, released);
    s.setMechanismProgress(mechanism.id, value);
    set.kick(mechanism.id);
    event = {
      kind: 'mechanism-progress',
      mechanismId: mechanism.id,
      mechanismType: mechanism.type,
      progress: value,
    };
  } else if (character) {
    event = { kind: 'tap-character', characterId: character.id };
  } else if (hotspot) {
    event = { kind: 'tap-hotspot', hotspotId: hotspot.id, linkedCharacterId: hotspot.linkedCharacterId };
  }
  if (link) {
    if (set.spread.mechanisms.some((m) => m.id === link)) {
      const success =
        s.readingMode === 'interactive-task' &&
        !s.taskStateBySpread[set.spread.id]?.completed &&
        isTaskTarget(set, handle);
      if (success) s.setMechanismProgress(link, 1);
      else s.toggleMechanismProgress(link);
    }
    set.kick(link);
  }
  const dialogue = character && getCharacterDialogue(character, set.spread);
  if (dialogue) mixer.playSfx(dialogue.sfx);
  else if (
    mechanism?.type === 'accordion-bridge' ||
    set.spread.mechanisms.find((m) => m.id === link)?.type === 'accordion-bridge'
  ) {
    mixer.playSfx(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'splash' : 'unfold', 0.68);
  } else if (/jar|honey/.test(id)) mixer.playSfx('clink');
  else if (mechanism?.type === 'wheel') mixer.playSfx('tick');
  else if (mechanism?.type === 'pull-tab') mixer.playSfx('slide');
  else mixer.playSfx(mechanism ? 'unfold' : 'tap-pop');
  if (event && s.submitTaskInteraction(set.index, event) !== 'ignored') return;
  if (s.readingMode === 'auto-read') return;
  if (character && dialogue) {
    s.showFloatingBadge({ title: dialogue.line, subtitle: character.name });
    void mixer.playSpeech({ text: dialogue.line, rate: 0.94 });
  } else if (s.readingMode === 'point-and-read') {
    const title = hotspot?.spokenWord ?? handle.label;
    s.showFloatingBadge({ title });
    const offline = s.availableBooks.find((b) => b.slug === s.activeBookSlug)?.offlineFallback ?? false;
    const url = wordTrack(set.spread, title, offline, hotspot?.audioTrackId);
    void mixer.playSpeech({ text: title, url, rate: 0.86 });
  }
}
