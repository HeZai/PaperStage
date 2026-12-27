import { describe, it, expect } from 'vitest';
import { runBookPipeline } from '@paperstage/pipeline';
import { parseBookManifest, type BookManifest } from '@paperstage/schema';
import { Mesh, Vector3 } from 'three/src/Three.Core.js';
import { pipsHoneyPicnicManifest as pip } from '../../../data/pipsHoneyPicnic.ts';
import legacy from '../../../../public/books/pips-honey-picnic/book.json';
import { getCharacterDialogue } from '../../readingModes/index.ts';
import { voiceClip, wordTrack } from '../../audio/voice.ts';
import { programFor } from '../../timeline/program.ts';
import { art } from '../art.ts';
import { Diorama } from '../diorama.ts';
import { plan, compose } from '../scenes.ts';
import { dragProgress } from '../actions.ts';

function build(manifest: BookManifest, index: number) {
  const recipe = plan(manifest, index);
  const set = new Diorama(index, recipe.floor, recipe.spread, (source) => {
    if (typeof source === 'string') expect(recipe.sheets).toContain(art[source][0]);
    return undefined;
  });
  compose(set, recipe);
  return set;
}

function pose(set: Diorama) {
  set.root.updateMatrixWorld();
  const result: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) result.push(...obj.matrixWorld.elements);
  });
  return result;
}

function checkBook(manifest: BookManifest) {
  for (let i = -1; i < manifest.spreads.length; i++) {
    const set = build(manifest, i);
    expect(set.handles.size).toBeGreaterThan(0);
    set.step(0, 0, 1, {}, null, true);
    const start = pose(set);
    expect(start.length).toBeGreaterThan(0);
    for (const m of set.spread?.mechanisms ?? []) {
      expect(set.handles.has(m.id), m.id).toBe(true);
      set.step(0, 0, 1, { [m.id]: 0.67 }, null, true);
      expect(pose(set), m.id).not.toEqual(start);
    }
    // Compare a long dwell to a single frame at the same time. Incrementing a
    // position in an animation loop would otherwise slowly lose paper actors.
    const all = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
    for (let frame = 0; frame < 720; frame++) set.step(frame / 60, 1 / 60, 1, all, null, true);
    set.step(12, 1 / 60, 1, all, null, true);
    const settled = pose(set);
    expect(settled.every(Number.isFinite)).toBe(true);
    const fresh = build(manifest, i);
    fresh.step(12, 1 / 60, 1, all, null, true);
    expect(settled, set.root.name).toEqual(pose(fresh));
    set.step(0, 0, 1, {}, null, true);
    expect(pose(set)).toEqual(start);
    set.step(0, 0, 0, {}, null, true);
    expect(pose(set)).toEqual([]);
    set.dispose();
    fresh.dispose();
    expect(set.root.children).toHaveLength(0);
  }
}
async function edition(theme: string, spreadCount: number) {
  return (
    await runBookPipeline({
      theme,
      spreadCount,
      env: {},
      offline: true,
      dryRun: true,
      englishLevel: 'ort-stage-1-plus',
    })
  ).manifest;
}

describe('All cover and spread assemblies', () => {
  it('moves every hinge of the bundled book without drift', () => checkBook(pip));
  it('repairs the shipped offline edition without mutating its saved manifest', () => {
    const manifest = parseBookManifest(legacy);
    const initial = structuredClone(manifest);
    checkBook(manifest);
    expect(manifest).toEqual(initial);
  });
  it.each(["Pip's Honey Picnic", "Lumi's Little Treasures"])(
    'animates all generated chapters of %s, including repeats',
    async (theme) => {
      checkBook(await edition(theme, 12));
    },
  );
  it.each([
    ['bundled', pip],
    ['exported', parseBookManifest(legacy)],
  ] as const)('provides local English sound for every speaking part in the %s edition', (_edition, book) => {
    const phrases = new Set<string>();
    for (const [i, spread] of book.spreads.entries()) {
      const scene = build(book, i);
      const task = spread.interactiveTask!;
      phrases.add(task.promptText);
      phrases.add(task.successMessage);
      for (const { words } of spread.sentences) for (const { word } of words) phrases.add(word);
      for (const part of scene.handles.values()) {
        expect(part.label).not.toMatch(/mechanism|^\d+\./i);
        phrases.add(
          part.character
            ? getCharacterDialogue(part.character, spread).line
            : (part.hotspot?.spokenWord ?? part.label),
        );
      }
      scene.dispose();
    }
    expect([...phrases].filter((t) => !voiceClip(t))).toEqual([]);
    for (const text of phrases) {
      const clip = voiceClip(text)!;
      expect(clip.url).toMatch(/^\/voice\/.+\.mp3$/);
      expect(clip.offset).toBeGreaterThanOrEqual(0);
      expect(clip.duration).toBeGreaterThan(0.3);
    }
  });
  it('chooses recorded word tracks for other books and skips the offline cue tones', async () => {
    const spread = (await edition("Lumi's Lantern Walk", 9)).spreads[0]!;
    const hs = spread.hotspots[0]!;
    const track = spread.audioTracks.find((t) => t.id === hs.audioTrackId)!;
    expect(track.role).toBe('word-pronunciation');
    expect(wordTrack(spread, hs.spokenWord.toUpperCase() + '!', false)).toBe(track.src);
    expect(wordTrack(spread, hs.spokenWord, false, hs.audioTrackId)).toBe(track.src);
    expect(wordTrack(spread, hs.spokenWord, false, spread.sentences[0]!.audioTrackId)).toBeUndefined();
    expect(wordTrack(spread, hs.spokenWord, true, hs.audioTrackId)).toBeUndefined();
    expect(wordTrack(spread, 'Missing', false)).toBeUndefined();
  });
  it('assigns the spoken recording and actor cues to the renumbered chapter', async () => {
    const book = await edition("Pip's Honey Picnic", 3);
    const last = book.spreads.at(-1)!;
    const { spread, lines } = programFor(last, true);
    expect(lines[0]?.url).toBe('/voice/page-9.mp3');
    const actions = spread.autoPlayTimeline.cues.filter((c) => c.action === 'set-character-state');
    expect(actions.length).toBeGreaterThan(0);
    for (const cue of actions) expect(last.characters.map((c) => c.id)).toContain(cue.characterId);
  });
  it.each([
    [-1, 'beeBody', ['beeFront', 'beeBack'], 0.3],
    [4, 'thorax', ['leftWing', 'rightWing'], 0.3],
    [-1, 'waving', ['paw'], 0.29],
    [-1, 'kitten', ['tail'], 0.16],
    [0, 'clock', ['second-hand'], 0.15],
    [-1, 'owlBody', ['owlLeft', 'owlRight'], 0.25],
  ] as const)(
    'keeps the joint and scale of %s / %s fixed while it moves',
    async (index, torso, parts, minimum) => {
      const book = torso === 'owlBody' ? await edition("Lumi's Little Treasures", 9) : pip;
      const scene = build(book, index);
      const body = scene.root.getObjectByName(torso)!;
      for (const name of parts) {
        const insert = body.getObjectByName(name)!;
        const pivot = insert.parent!;
        const getRoot = () => body.worldToLocal(pivot.getWorldPosition(new Vector3()));
        scene.step(0, 0, 1, {}, null, false);
        const socket = getRoot();
        const orientation = pivot.quaternion.clone();
        scene.kick(body.userData.handle);
        let sweep = 0;
        for (let i = 1; i < 122; i++) {
          scene.step(i / 60, 1 / 60, 1, {}, null, false);
          expect(getRoot().distanceTo(socket)).toBeLessThan(1e-8);
          expect(insert.getWorldScale(new Vector3()).distanceTo(insert.scale)).toBeLessThan(1e-8);
          sweep = Math.max(sweep, orientation.angleTo(pivot.quaternion));
        }
        expect(sweep).toBeGreaterThan(minimum);
      }
      scene.dispose();
    },
  );
  it('splashes once on landing, even on a slow, reversed or shaky pull', () => {
    const scene = build(pip, 4);
    const bridge = scene.mech('accordion-bridge').id;
    const hits: string[] = [];
    scene.onEffect = (sound) => hits.push(sound);
    const drop = scene.root.getObjectByName('water-drop')!;
    let t = 0;
    function drag(progress: number, instant = false) {
      t += 1 / 30;
      scene.step(t, 1 / 30, 1, { [bridge]: progress }, bridge, instant);
    }
    for (const p of [0.1, 0.46, 0.66, 0.73, 0.12, 0.65, 0.74, 0.81]) drag(p);
    expect(hits).toEqual([]);
    expect(drop.visible).toBe(false);
    for (const p of [0.88, 0.8, 0.91, 0.83, 0.99]) drag(p);
    expect(hits).toEqual(['splash']);
    expect(drop.visible).toBe(true);
    for (let i = 0; i < 40; i++) drag(1);
    expect(drop.visible).toBe(false);
    drag(0.45);
    drag(1);
    expect(hits).toEqual(['splash', 'splash']);
    drag(0, true);
    drag(1, true);
    drag(1);
    expect(hits).toHaveLength(2);
    scene.dispose();
  });
  it('handles assets from a custom chapter even if they are outside the usual sheets', () => {
    const manifest = structuredClone(pip);
    const s = manifest.spreads[0]!;
    s.id = 'spread-1-custom';
    s.hotspots[0]!.spokenWord = 'Fridge';
    s.hotspots[1]!.spokenWord = 'Moon';
    const stage = build(manifest, 0);
    expect(stage.root.getObjectByName('fridge')).toBeDefined();
    expect(stage.root.getObjectByName('moon')).toBeDefined();
    stage.dispose();
  });
  it('follows the chapter when the edition is abridged', async () => {
    const book = await edition("Pip's Honey Picnic", 3);
    const final = book.spreads.at(-1)!;
    const scene = build(book, 2);
    expect(scene.floor).toBe('evening');
    expect(getCharacterDialogue(final.characters[0]!, final).line).toMatch(/good night/i);
    scene.dispose();
  });
  it('wraps a full dial, stops a day/night wheel and allows a tab to reverse at mid-travel', () => {
    const pantry = build(pip, 2),
      garden = build(pip, 3),
      evening = build(pip, 8);
    const dial = pantry.handles.get(pantry.mech('wheel').id)!;
    const sunset = evening.handles.get(evening.mech('wheel').id)!;
    const tab = garden.handles.get(garden.mech('pull-tab').id)!;
    expect(dragProgress(dial, 0, 0, 0, -Math.PI / 3, 90)).toBeCloseTo(5 / 6);
    expect(dragProgress(dial, 5 / 6, 0, 0, Math.PI / 3, 90)).toBeCloseTo(0);
    expect(dragProgress(sunset, 0, 0, 0, -2 * Math.PI, 90)).toBe(1);
    expect(dragProgress(sunset, 1, 0, 0, 2 * Math.PI, 90)).toBe(0);
    expect(dragProgress(tab, 0.5, -22, 70, undefined, 110)).toBeCloseTo(0.3);
    for (const stage of [pantry, garden, evening]) stage.dispose();
  });
});
