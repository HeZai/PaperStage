import type { CharacterSpec, InteractiveTaskSpec, MechanismSpec, SpreadSpec } from '@paperstage/schema';
import { wordKey } from '@paperstage/schema/word';
import { chapterKey } from '../../data/chapter.ts';
import type { SfxPreset } from '../audio/audioMixer.ts';

export type TaskInteractionEvent =
  | { kind: 'tap-word'; word: string }
  | {
      kind: 'tap-hotspot';
      hotspotId: string;
      linkedCharacterId?: string;
    }
  | {
      kind: 'tap-character';
      characterId: string;
    }
  | {
      kind: 'mechanism-progress';
      mechanismId: string;
      mechanismType: MechanismSpec['type'];
      progress: number;
    };

export interface TaskEvaluationResult {
  outcome: 'success' | 'hint' | 'ignored';
  /** IDs of hotspots, mechanisms, or characters to pulse with golden hint glow */
  hintTargetIds: string[];
  /** Friendly English feedback message (praise on success, encouraging hint on wrong tap) */
  message: string;
}

/** Completion thresholds for interactive pop-up mechanisms in interactive-task mode */
export const MECHANISM_COMPLETION_THRESHOLDS: Record<MechanismSpec['type'], number> = {
  flap: 0.58,
  'pull-tab': 0.65,
  wheel: 0.12,
  'v-fold': 0.5,
  'parallel-box': 0.5,
  'accordion-bridge': 0.5,
};

/**
 * Resolves all IDs (hotspots + linked mechanisms/characters) that should glow as hints
 * for a given InteractiveTaskSpec.
 */
export function resolveTaskHintTargets(task: InteractiveTaskSpec, spread: SpreadSpec): string[] {
  const targets = new Set<string>(task.targetIds);

  for (const hs of spread.hotspots) {
    if (targets.has(hs.id)) {
      if (hs.linkedMechanismId) targets.add(hs.linkedMechanismId);
      if (hs.linkedCharacterId) targets.add(hs.linkedCharacterId);
    } else if (hs.linkedMechanismId && targets.has(hs.linkedMechanismId)) {
      targets.add(hs.id);
    }
  }

  return Array.from(targets);
}

/** Ignore edge punctuation, but preserve apostrophes inside a word. */
export function wordMatchesTarget(word: string, ids: string[]) {
  const key = wordKey(word);
  return !!key && ids.some((id) => wordKey(id) === key);
}

/** Only the declared targets and their linked pieces can earn a star. */
export function evaluateInteractiveTaskInteraction(
  task: InteractiveTaskSpec | undefined,
  event: TaskInteractionEvent,
  spread: SpreadSpec,
  alreadyCompleted = false,
): TaskEvaluationResult {
  const ignored: TaskEvaluationResult = { outcome: 'ignored', hintTargetIds: [], message: '' };
  if (!task || alreadyCompleted) return ignored;
  const targets = resolveTaskHintTargets(task, spread);
  let matched = false;
  switch (event.kind) {
    case 'tap-word':
      if (task.kind !== 'find-word') return ignored;
      matched = wordMatchesTarget(event.word, task.targetIds);
      break;
    case 'tap-hotspot':
      matched =
        targets.includes(event.hotspotId) ||
        (!!event.linkedCharacterId && task.targetIds.includes(event.linkedCharacterId));
      break;
    case 'tap-character':
      matched = targets.includes(event.characterId);
      break;
    case 'mechanism-progress':
      matched = targets.includes(event.mechanismId);
      if (matched && event.progress < MECHANISM_COMPLETION_THRESHOLDS[event.mechanismType]) return ignored;
      break;
  }
  return matched
    ? { outcome: 'success', hintTargetIds: [], message: task.successMessage }
    : { outcome: 'hint', hintTargetIds: targets, message: task.hintText ?? task.promptText };
}

export interface CharacterDialogueCue {
  line: string;
  sfx: SfxPreset | (string & {});
}

export type DialogueResolver = (
  character: CharacterSpec,
  spread: SpreadSpec,
  bookSlug: string | null,
) => CharacterDialogueCue | undefined;

let activeDialogueBookSlug: string | null = null;
let externalDialogueResolver: DialogueResolver | null = null;

/** 记录当前 3D 机关书的 slug，使点读角色对话无需修改调用签名即可命中对应书籍模块 */
export function setActiveDialogueBook(slug: string | null): void {
  activeDialogueBookSlug = slug;
}

/** 由 /stage/ 场景注册表注入角色对话解析器，保持本模块对 Three.js 零静态依赖（不污染主书架打包） */
export function registerDialogueResolver(resolver: DialogueResolver | null): void {
  externalDialogueResolver = resolver;
}

/**
 * 返回点读模式下点击角色的纯英文对话与音效 ID。
 * 优先查询 bookRegistry 注入的按书角色台词，未命中时回退至既有 Pip / Momo / Buzzy 台词表。
 */
export function getCharacterDialogue(
  character: CharacterSpec,
  spread: SpreadSpec,
  bookSlug?: string,
): CharacterDialogueCue {
  const resolved = externalDialogueResolver?.(character, spread, bookSlug ?? activeDialogueBookSlug);
  if (resolved) return resolved;

  // Shorter editions keep a chapter's name but assign a different page number.
  const beat = chapterKey(spread);
  const lower = `${character.id} ${character.name}`.toLowerCase();

  if (lower.includes('momo') || lower.includes('cat')) {
    const lines: Record<string, string> = {
      'pack-the-basket': 'Meow! Look at the shiny red apple!',
      'empty-jar': 'Hee-hee! Where did all the honey go?',
      'follow-the-bee': 'Look! Let us follow the little bee!',
      'across-the-stream': 'Hop, hop! Watch me leap across the brook!',
      'hide-and-seek': 'Peek-a-boo! Is Buzzy in the yellow flower?',
      'too-high': 'Climb on my shoulders, Pip! Up we go!',
      'picnic-feast': 'Hooray! Let us share our sweet honey picnic!',
      'sweet-good-night': 'Hee-hee! Pip, you have honey on your nose!',
    };
    return {
      line: lines[beat] ?? 'Meow! Hello, my friend!',
      sfx: 'giggle',
    };
  }

  if (lower.includes('buzzy') || lower.includes('bee')) {
    const lines: Record<string, string> = {
      'wake-up': 'Buzz, buzz! Good morning, Pip! Look at the sun!',
      'follow-the-bee': 'Buzz! Follow me through the blooming garden gate!',
      'hide-and-seek': 'Peek-a-boo! You found me in the yellow flower!',
      'too-high': 'Buzz, buzz! Sweet golden honey is up in the tree!',
      'picnic-feast': 'Buzz, buzz! Happy to share my sweet honey!',
    };
    return {
      line: lines[beat] ?? 'Buzz, buzz! What a sunny day!',
      sfx: 'hop',
    };
  }

  if (!lower.includes('pip') && !lower.includes('bear')) {
    return {
      line: spread.sentences[spread.characters.indexOf(character)]?.text ?? spread.sentences[0]!.text,
      sfx: 'hop',
    };
  }

  // Pip the Bear
  const pipLines: Record<string, string> = {
    'wake-up': 'Good morning! Look at the bright morning sun!',
    'pack-the-basket': 'I have an apple and some warm bread!',
    'empty-jar': 'Oh no! The honey jar is empty!',
    'follow-the-bee': 'Look! A little bee! Let us follow the bee!',
    'across-the-stream': 'Jump, jump! Over the babbling brook!',
    'hide-and-seek': 'Where is the bee? Let us check the flowers!',
    'too-high': 'Uh-oh, too high! Thank you for helping, Momo!',
    'picnic-feast': 'Thank you, bee! Yum, yum! Sweet honey!',
    'sweet-good-night': 'Yum, yum! Good night, warm golden sun!',
  };
  return {
    line: pipLines[beat] ?? 'Hello! Let us read together!',
    sfx: beat === 'pack-the-basket' || beat === 'picnic-feast' ? 'munch' : 'hop',
  };
}
