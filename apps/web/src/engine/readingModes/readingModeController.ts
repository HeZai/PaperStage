import type {
  CharacterSpec,
  InteractiveTaskSpec,
  MechanismSpec,
  SpreadSpec,
} from '@paperstage/schema';
import type { SfxPreset } from '../audio/audioMixer.ts';

export type TaskInteractionEvent =
  | {
      kind: 'tap-hotspot';
      hotspotId: string;
      linkedMechanismId?: string;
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
export function resolveTaskHintTargets(
  task: InteractiveTaskSpec,
  spread: SpreadSpec,
): string[] {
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

/**
 * Evaluates a child's interaction in `interactive-task` mode.
 * - Matches target hotspots, characters, OR interactive mechanisms pushed past threshold.
 * - Wrong taps NEVER punish: returns `outcome: 'hint'` with golden hint target IDs & prompt replay cue.
 */
export function evaluateInteractiveTaskInteraction(
  task: InteractiveTaskSpec | undefined,
  event: TaskInteractionEvent,
  spread: SpreadSpec,
  alreadyCompleted = false,
): TaskEvaluationResult {
  if (!task || alreadyCompleted) {
    return { outcome: 'ignored', hintTargetIds: [], message: '' };
  }

  const targetSet = new Set(task.targetIds);
  const hintTargetIds = resolveTaskHintTargets(task, spread);

  // Also allow matching any linked mechanism/hotspot of the task's targets
  const acceptedSet = new Set<string>(hintTargetIds);

  if (event.kind === 'tap-hotspot') {
    const matched =
      targetSet.has(event.hotspotId) ||
      acceptedSet.has(event.hotspotId) ||
      (event.linkedMechanismId ? targetSet.has(event.linkedMechanismId) : false) ||
      (event.linkedCharacterId ? targetSet.has(event.linkedCharacterId) : false);

    if (matched) {
      return {
        outcome: 'success',
        hintTargetIds: [],
        message: task.successMessage,
      };
    }

    return {
      outcome: 'hint',
      hintTargetIds,
      message: task.hintText ?? `Almost! Look for the golden glow: ${task.promptText}`,
    };
  }

  if (event.kind === 'tap-character') {
    // Spread 5 prompt specifically invites tapping Pip or Momo by the bridge
    const promptLower = task.promptText.toLowerCase();
    const charSpec = spread.characters.find((c) => c.id === event.characterId);
    const charNameFirst = charSpec?.name.split(' ')[0]?.toLowerCase() ?? '';
    const promptMentionsChar =
      task.kind === 'tap-hotspot' &&
      charNameFirst.length > 0 &&
      promptLower.includes(`tap ${charNameFirst}`) ||
      (task.kind === 'tap-hotspot' &&
        charNameFirst.length > 0 &&
        promptLower.includes(`or ${charNameFirst}`));

    if (targetSet.has(event.characterId) || acceptedSet.has(event.characterId) || promptMentionsChar) {
      return {
        outcome: 'success',
        hintTargetIds: [],
        message: task.successMessage,
      };
    }

    return {
      outcome: 'hint',
      hintTargetIds,
      message: task.hintText ?? `Good try! Follow the golden glow: ${task.promptText}`,
    };
  }

  // Mechanism manipulation (flap, pull-tab, wheel)
  const threshold = MECHANISM_COMPLETION_THRESHOLDS[event.mechanismType] ?? 0.6;
  const isTargetMechanism =
    targetSet.has(event.mechanismId) || acceptedSet.has(event.mechanismId);

  if (isTargetMechanism) {
    if (event.progress >= threshold) {
      return {
        outcome: 'success',
        hintTargetIds: [],
        message: task.successMessage,
      };
    }
    // Still dragging toward threshold — don't interrupt with a wrong-tap hint
    return { outcome: 'ignored', hintTargetIds: [], message: '' };
  }

  return {
    outcome: 'hint',
    hintTargetIds,
    message: task.hintText ?? `Try the glowing spot! ${task.promptText}`,
  };
}

export interface CharacterDialogueCue {
  line: string;
  sfx: SfxPreset;
}

/**
 * Returns warm, age-appropriate (5–7yo, ORT Stage 2) English dialogue & SFX for a character tap
 * in `point-and-read` mode.
 */
export function getCharacterDialogue(
  character: CharacterSpec,
  spread: SpreadSpec,
): CharacterDialogueCue {
  const lower = `${character.id} ${character.name}`.toLowerCase();

  if (lower.includes('momo') || lower.includes('cat')) {
    const lines: Record<number, string> = {
      1: 'Meow! Look at the shiny red apple!',
      2: 'Hee-hee! Where did all the honey go?',
      3: 'Look! Let us follow the little bee!',
      4: 'Hop, hop! Watch me leap across the brook!',
      5: 'Peek-a-boo! Is Buzzy in the yellow flower?',
      6: 'Climb on my shoulders, Pip! Up we go!',
      7: 'Hooray! Let us share our sweet honey picnic!',
      8: 'Hee-hee! Pip, you have honey on your nose!',
    };
    return {
      line: lines[spread.index] ?? 'Meow! Hello, my friend!',
      sfx: 'giggle',
    };
  }

  if (lower.includes('buzzy') || lower.includes('bee')) {
    const lines: Record<number, string> = {
      0: 'Buzz, buzz! Good morning, Pip! Look at the sun!',
      3: 'Buzz! Follow me through the blooming garden gate!',
      5: 'Peek-a-boo! You found me in the yellow flower!',
      6: 'Buzz, buzz! Sweet golden honey is up in the tree!',
      7: 'Buzz, buzz! Happy to share my sweet honey!',
    };
    return {
      line: lines[spread.index] ?? 'Buzz, buzz! What a sunny day!',
      sfx: 'hop',
    };
  }

  // Pip the Bear
  const pipLines: Record<number, string> = {
    0: 'Good morning! Look at the bright morning sun!',
    1: 'I have an apple and some warm bread!',
    2: 'Oh no! The honey jar is empty!',
    3: 'Look! A little bee! Let us follow the bee!',
    4: 'Jump, jump! Over the babbling brook!',
    5: 'Where is the bee? Let us check the flowers!',
    6: 'Uh-oh, too high! Thank you for helping, Momo!',
    7: 'Thank you, bee! Yum, yum! Sweet honey!',
    8: 'Yum, yum! Good night, warm golden sun!',
  };
  return {
    line: pipLines[spread.index] ?? 'Hello! Let us read together!',
    sfx: spread.index === 1 || spread.index === 7 ? 'munch' : 'hop',
  };
}
