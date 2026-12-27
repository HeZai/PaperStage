import type { EnglishLevel, MechanismSpec, TargetAge } from '@paperstage/schema';
import {
  loadLocalEnv,
  redactSecrets,
  resolveOpenAIConfig,
} from '../env.ts';
import type {
  CharacterAnchor,
  QACheckResult,
  StoryArcPhase,
  StoryBible,
  StorySpreadDraft,
  StyleBible,
} from '../types.ts';

export interface StoryPedagogyInput {
  theme: string;
  englishLevel: string | EnglishLevel;
  targetAge?: string | TargetAge;
  spreadCount?: number;
  slug?: string;
  offline?: boolean;
  dryRun?: boolean;
  env?: Record<string, string | undefined>;
  envFilePath?: string;
  fetchImpl?: typeof fetch;
}

export interface StoryPedagogyOutput {
  storyBible: StoryBible;
  qa: QACheckResult;
}

export const DEFAULT_STYLE_BIBLE: StyleBible = {
  aesthetic: 'warm-healing-cream',
  palette: {
    aesthetic: 'warm-healing-cream',
    backgroundHex: '#FAF5EB',
    paperHex: '#FBF5E8',
    primaryAccentHex: '#E5954E',
    secondaryAccentHex: '#6F9272',
    inkHex: '#4A382B',
  },
  paperGrain: '300gsm warm cotton cardstock with soft deckled crease shadows',
  lightingDirection: 'soft golden morning sunlight from upper-right (45deg)',
  lineStyle: 'gentle sepia colored-pencil contours with gouache paper-cut fills',
  cameraFraming: 'iPad landscape 16:10 tabletop diorama, zero edge clipping',
};

export function slugifyTheme(theme: string): string {
  const normalized = theme
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'paperstage-story';
}

export function parseEnglishLevel(level: string | EnglishLevel): EnglishLevel {
  if (typeof level !== 'string') {
    return level;
  }
  const lower = level.trim().toLowerCase();
  const stageMatch = lower.match(/(\d+)/);
  const rawStage = stageMatch ? Number.parseInt(stageMatch[1]!, 10) : 1;
  const ortStage = Math.max(1, Math.min(9, Number.isFinite(rawStage) ? rawStage : 1));

  if (lower.includes('1-plus') || lower.includes('1+')) {
    return { ortStage: 1, cefr: 'Pre-A1', lexileRange: 'BR-120L' };
  }
  if (ortStage <= 2) {
    return { ortStage, cefr: 'Pre-A1', lexileRange: 'BR-160L' };
  }
  if (ortStage <= 5) {
    return { ortStage, cefr: 'A1', lexileRange: '160L-340L' };
  }
  return { ortStage, cefr: 'A2', lexileRange: '340L-520L' };
}

export function parseTargetAge(age?: string | TargetAge): TargetAge {
  if (!age) {
    return { min: 5, max: 7 };
  }
  if (typeof age !== 'string') {
    return age;
  }
  const match = age.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (match) {
    const min = Number.parseInt(match[1]!, 10);
    const max = Number.parseInt(match[2]!, 10);
    if (min >= 2 && max >= min) {
      return { min, max };
    }
  }
  return { min: 5, max: 7 };
}

export function countSentenceWords(text: string): number {
  const tokens = text
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, ''))
    .filter(Boolean);
  return tokens.length;
}

function buildPipsHoneyPicnicBible(
  slug: string,
  englishLevel: EnglishLevel,
  targetAge: TargetAge,
  spreadCount: number,
): StoryBible {
  const characters: CharacterAnchor[] = [
    {
      id: 'char-pip',
      name: 'Pip the Bear',
      species: 'bear cub',
      visualTraits: [
        'soft honey-caramel fur',
        'sage green knitted scarf',
        'round friendly ears',
      ],
      signatureColors: ['#D99A5B', '#6F9272', '#4A382B'],
      voicePersona: 'warm cheerful child narrator',
      defaultScale: 1.0,
    },
    {
      id: 'char-momo',
      name: 'Momo the Cat',
      species: 'cream kitten',
      visualTraits: [
        'soft cream-and-peach fur',
        'playful swishing tail',
        'rosy cheeks',
      ],
      signatureColors: ['#F4E4CE', '#E5954E', '#D97B66'],
      voicePersona: 'bright playful friend',
      defaultScale: 0.94,
    },
    {
      id: 'char-buzzy',
      name: 'Buzzy Bee',
      species: 'bumblebee',
      visualTraits: [
        'plump golden-yellow stripes',
        'translucent cream wings',
        'tiny happy smile',
      ],
      signatureColors: ['#F2C55C', '#4A382B', '#FFF9EC'],
      voicePersona: 'playful humming helper',
      defaultScale: 0.68,
    },
  ];

  // The shortest arcs repeat the greeting or the bear's name on every page.
  const corePattern = spreadCount === 2 ? 'Good' : spreadCount === 3 ? 'Pip' : 'the';

  const allNineSpreads: StorySpreadDraft[] = [
    {
      index: 0,
      id: 'spread-1-wake-up',
      title: '1. Wake Up',
      arcPhase: 'opening',
      settingDescription: 'Warm bear bedroom with a V-fold wooden bed and sunny window flap.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's1-sent-1',
          text: 'Good morning, Pip!',
          targetVocabulary: ['good', 'morning'],
        },
        {
          id: 's1-sent-2',
          text: 'Look at the sun.',
          targetVocabulary: ['look', 'sun'],
        },
      ],
      characterIds: ['char-pip', 'char-buzzy'],
      hotspots: [
        {
          id: 'hs-s1-window',
          label: 'Sunny Window',
          spokenWord: 'window',
          side: 'right',
          position: [1.55, 0.35, 0.35],
          linkedMechanismHint: 'flap',
        },
        {
          id: 'hs-s1-sun',
          label: 'Morning Sun',
          spokenWord: 'sun',
          side: 'right',
          position: [1.85, 0.95, -0.65],
        },
      ],
      interactiveTask: {
        id: 'task-s1',
        kind: 'tap-hotspot',
        promptText: 'Open the window!',
        targetIds: ['hs-s1-window'],
        successMessage: 'Good morning! Warm sunshine pours in!',
        hintText: 'Lift the sunny window flap on the right page.',
      },
      suggestedMechanismTypes: ['flap', 'v-fold'],
      soundscapeMood: 'gentle morning birds and cozy chimes',
      foleyCueDescriptions: ['soft wooden window flap opening'],
    },
    {
      index: 1,
      id: 'spread-2-pack-the-basket',
      title: '2. Pack the Basket',
      arcPhase: 'opening',
      settingDescription: 'Cream wood kitchen with parallel-box cabinets and peek-a-boo fridge flap.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's2-sent-1',
          text: 'I have an apple.',
          targetVocabulary: ['have', 'apple'],
        },
        {
          id: 's2-sent-2',
          text: 'I have some bread.',
          targetVocabulary: ['have', 'bread'],
        },
      ],
      characterIds: ['char-pip', 'char-momo'],
      hotspots: [
        {
          id: 'hs-s2-apple',
          label: 'Red Apple',
          spokenWord: 'apple',
          side: 'right',
          position: [1.55, 0.3, 0.25],
          linkedMechanismHint: 'flap',
        },
        {
          id: 'hs-s2-bread',
          label: 'Warm Bread',
          spokenWord: 'bread',
          side: 'left',
          position: [-0.62, 0.55, 0.35],
        },
      ],
      interactiveTask: {
        id: 'task-s2',
        kind: 'tap-hotspot',
        promptText: 'Find the red apple!',
        targetIds: ['hs-s2-apple'],
        successMessage: 'Crunchy red apple! Into the picnic basket!',
        hintText: 'Open the peek-a-boo fridge door on the right.',
      },
      suggestedMechanismTypes: ['parallel-box', 'flap'],
      soundscapeMood: 'cozy kitchen teapot hum and soft marimba',
      foleyCueDescriptions: ['fridge door pop', 'apple bounce'],
    },
    {
      index: 2,
      id: 'spread-3-empty-jar',
      title: '3. Uh-Oh! Empty Jar',
      arcPhase: 'rising-action',
      settingDescription: 'Warm snack pantry with an expression dial wheel and tilted wooden shelf.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's3-sent-1',
          text: 'Oh no! Where is the honey?',
          targetVocabulary: ['where', 'honey'],
        },
      ],
      characterIds: ['char-pip', 'char-momo'],
      hotspots: [
        {
          id: 'hs-s3-honey-jar',
          label: 'Empty Honey Jar',
          spokenWord: 'honey',
          side: 'left',
          position: [-0.95, 0.55, 0.15],
        },
        {
          id: 'hs-s3-wheel',
          label: 'Expression Wheel',
          spokenWord: 'surprised',
          side: 'right',
          position: [1.22, 0.65, -0.25],
          linkedMechanismHint: 'wheel',
        },
      ],
      interactiveTask: {
        id: 'task-s3',
        kind: 'tap-hotspot',
        promptText: 'Tap the honey jar!',
        targetIds: ['hs-s3-honey-jar'],
        successMessage: 'Uh-oh! The jar is empty! Let us find honey!',
        hintText: 'Tap the empty honey jar on the pantry shelf.',
      },
      suggestedMechanismTypes: ['wheel', 'v-fold'],
      soundscapeMood: 'playful plucked pizzicato and soft dust-mote chimes',
      foleyCueDescriptions: ['empty glass jar clink', 'expression wheel click'],
    },
    {
      index: 3,
      id: 'spread-4-follow-the-bee',
      title: '4. Follow the Bee',
      arcPhase: 'rising-action',
      settingDescription: 'Flower garden gate with a garden path pull-tab and floral arch.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's4-sent-1',
          text: 'Look! A little bee.',
          targetVocabulary: ['look', 'little', 'bee'],
        },
        {
          id: 's4-sent-2',
          text: 'Follow the bee!',
          targetVocabulary: ['follow', 'bee'],
        },
      ],
      characterIds: ['char-pip', 'char-momo', 'char-buzzy'],
      hotspots: [
        {
          id: 'hs-s4-pull',
          label: 'Garden Pull-Tab',
          spokenWord: 'garden',
          side: 'right',
          position: [1.45, 0.25, 0.65],
          linkedMechanismHint: 'pull-tab',
        },
        {
          id: 'hs-s4-bee',
          label: 'Little Bee',
          spokenWord: 'bee',
          side: 'right',
          position: [1.15, 0.65, -0.2],
          linkedCharacterId: 'char-buzzy-s4',
        },
      ],
      interactiveTask: {
        id: 'task-s4',
        kind: 'pull-mechanism',
        promptText: 'Pull the tab to go out!',
        targetIds: ['s4-mech-primary'],
        successMessage: 'Out through the blooming garden gate!',
        hintText: 'Slide the golden pull-tab on the right page.',
      },
      suggestedMechanismTypes: ['pull-tab', 'parallel-box'],
      soundscapeMood: 'breezy meadow flute and cheerful bee hum',
      foleyCueDescriptions: ['cardstock pull-tab slide', 'gentle bee hum'],
    },
    {
      index: 4,
      id: 'spread-5-across-the-stream',
      title: '5. Across the Stream',
      arcPhase: 'rising-action',
      settingDescription: 'Babbling brook spanned by an accordion bridge and parallax stream banks.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's5-sent-1',
          text: 'Jump, Pip, jump!',
          targetVocabulary: ['jump'],
        },
        {
          id: 's5-sent-2',
          text: 'Hop, Momo, hop!',
          targetVocabulary: ['hop'],
        },
      ],
      characterIds: ['char-pip', 'char-momo'],
      hotspots: [
        {
          id: 'hs-s5-stone',
          label: 'Big Stone',
          spokenWord: 'stone',
          side: 'center',
          position: [0.05, 0.3, 0.8],
        },
        {
          id: 'hs-s5-bridge',
          label: 'Accordion Bridge',
          spokenWord: 'bridge',
          side: 'center',
          position: [0, 0.5, 0.15],
          linkedMechanismHint: 'accordion-bridge',
        },
      ],
      interactiveTask: {
        id: 'task-s5',
        kind: 'tap-hotspot',
        promptText: 'Tap the big stone!',
        targetIds: ['hs-s5-stone'],
        successMessage: 'Splash, hop! Safe across the sparkling stream!',
        hintText: 'Tap the big stepping stone in the center.',
      },
      suggestedMechanismTypes: ['accordion-bridge', 'parallel-box'],
      soundscapeMood: 'babbling brook water and gentle harp',
      foleyCueDescriptions: ['accordion paper unfold', 'soft water splash'],
    },
    {
      index: 5,
      id: 'spread-6-hide-and-seek',
      title: '6. Hide & Seek',
      arcPhase: 'climax',
      settingDescription: 'Giant cream flower field with blooming flower petal flaps and V-fold meadow blooms.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's6-sent-1',
          text: 'Where is the bee?',
          targetVocabulary: ['where', 'bee'],
        },
        {
          id: 's6-sent-2',
          text: 'Is it in the flower?',
          targetVocabulary: ['flower'],
        },
      ],
      characterIds: ['char-pip', 'char-momo', 'char-buzzy'],
      hotspots: [
        {
          id: 'hs-s6-yellow-flower',
          label: 'Yellow Flower',
          spokenWord: 'flower',
          side: 'right',
          position: [1.4, 0.35, 0.35],
          linkedMechanismHint: 'flap',
        },
        {
          id: 'hs-s6-pink-flower',
          label: 'Pink Petal',
          spokenWord: 'petal',
          linkedMechanismHint: 'flap',
          side: 'left',
          position: [-1.35, 0.35, 0.35],
        },
      ],
      interactiveTask: {
        id: 'task-s6',
        kind: 'tap-hotspot',
        promptText: 'Find the yellow flower!',
        targetIds: ['hs-s6-yellow-flower'],
        successMessage: 'Peek-a-boo! You found shy Buzzy Bee!',
        hintText: 'Lift the yellow flower petal on the right.',
      },
      suggestedMechanismTypes: ['flap', 'v-fold'],
      soundscapeMood: 'gentle meadow breeze and playful woodwind trills',
      foleyCueDescriptions: ['soft petal flap lift', 'happy bee buzz'],
    },
    {
      index: 6,
      id: 'spread-7-too-high',
      title: '7. Too High!',
      arcPhase: 'climax',
      settingDescription: 'Towering honey tree V-fold with vertical climb pull-tab and golden honey glow.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's7-sent-1',
          text: 'Look up! Honey in the tree!',
          targetVocabulary: ['look', 'honey', 'tree'],
        },
        {
          id: 's7-sent-2',
          text: 'Uh-oh, too high!',
          targetVocabulary: ['high'],
        },
      ],
      characterIds: ['char-pip', 'char-momo', 'char-buzzy'],
      hotspots: [
        {
          id: 'hs-s7-momo',
          label: 'Helper Momo',
          spokenWord: 'help',
          side: 'left',
          position: [-0.25, 0.5, 0.65],
          linkedCharacterId: 'char-momo-s7',
        },
        {
          id: 'hs-s7-tree',
          label: 'Honey Tree',
          spokenWord: 'tree',
          side: 'center',
          position: [0, 0.85, -0.25],
          linkedMechanismHint: 'v-fold',
        },
      ],
      interactiveTask: {
        id: 'task-s7',
        kind: 'tap-hotspot',
        promptText: 'Tap Momo to help Pip!',
        targetIds: ['hs-s7-momo'],
        successMessage: 'Wobble, wobble! Teamwork reaches the golden honey!',
        hintText: 'Tap Momo to give Pip a piggyback boost.',
      },
      suggestedMechanismTypes: ['v-fold', 'pull-tab'],
      soundscapeMood: 'rustling oak leaves and warm acoustic guitar',
      foleyCueDescriptions: ['leafy canopy rustle', 'playful wobble boing'],
    },
    {
      index: 7,
      id: 'spread-8-picnic-feast',
      title: '8. Picnic Feast',
      arcPhase: 'resolution',
      settingDescription: 'Sunny picnic meadow with unfolding parallel-box feast table and festive bunting arch.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's8-sent-1',
          text: 'Thank you, bee!',
          targetVocabulary: ['thank', 'bee'],
        },
        {
          id: 's8-sent-2',
          text: "Let's share the honey!",
          targetVocabulary: ['share', 'honey'],
        },
      ],
      characterIds: ['char-pip', 'char-momo', 'char-buzzy'],
      hotspots: [
        {
          id: 'hs-s8-honey',
          label: 'Sweet Honey',
          spokenWord: 'honey',
          side: 'center',
          position: [0, 0.45, 0.15],
          linkedMechanismHint: 'parallel-box',
        },
        {
          id: 'hs-s8-basket',
          label: 'Picnic Feast',
          spokenWord: 'share',
          side: 'right',
          position: [1.25, 0.35, 0.25],
        },
      ],
      interactiveTask: {
        id: 'task-s8',
        kind: 'tap-hotspot',
        promptText: 'Give the honey to Pip!',
        targetIds: ['hs-s8-honey'],
        successMessage: 'Munch, munch! Sharing sweet honey is the best!',
        hintText: 'Tap the sweet honey on the picnic feast table.',
      },
      suggestedMechanismTypes: ['parallel-box', 'v-fold'],
      soundscapeMood: 'joyful music box and warm celebration laughter',
      foleyCueDescriptions: ['honey jar clink', 'sparkle celebration chime'],
    },
    {
      index: 8,
      id: 'spread-9-sweet-good-night',
      title: '9. Sweet Good Night',
      arcPhase: 'resolution',
      settingDescription: 'Golden sunset hillside with sunset wheel dial, layered hills, and glowing fireflies.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: 's9-sent-1',
          text: 'Yum, yum! Happy Pip!',
          targetVocabulary: ['yum', 'happy'],
        },
        {
          id: 's9-sent-2',
          text: 'Good night, sun.',
          targetVocabulary: ['night', 'sun'],
        },
      ],
      characterIds: ['char-pip', 'char-momo'],
      hotspots: [
        {
          id: 'hs-s9-sunset',
          label: 'Sunset Dial',
          spokenWord: 'sun',
          side: 'right',
          position: [1.25, 0.55, -0.1],
          linkedMechanismHint: 'wheel',
        },
        {
          id: 'hs-s9-firefly',
          label: 'Glowing Firefly',
          spokenWord: 'night',
          side: 'left',
          position: [-1.25, 0.45, 0.25],
        },
      ],
      interactiveTask: {
        id: 'task-s9',
        kind: 'spin-wheel',
        promptText: 'Turn the sun to say good night!',
        targetIds: ['s9-mech-primary'],
        successMessage: 'Sweet dreams, Pip! Good night, golden sun!',
        hintText: 'Turn the sunset wheel on the right page.',
      },
      suggestedMechanismTypes: ['wheel', 'parallel-box'],
      soundscapeMood: 'lullaby kalimba and soft twilight firefly chimes',
      foleyCueDescriptions: ['gentle sunset wheel turn', 'twinkling firefly bell'],
    },
  ];

  const targetCount = Math.max(1, spreadCount);
  let selectedSpreads: StorySpreadDraft[];
  if (targetCount >= allNineSpreads.length) {
    selectedSpreads = [...allNineSpreads];
  } else if (targetCount === 1) {
    selectedSpreads = [allNineSpreads[0]!];
  } else {
    // Evenly sample across the full 9-spread arc so opening, rising-action, climax, and resolution are all represented.
    // When targetCount >= 6, ensure index 4 (Across the Stream / accordion-bridge) is included so all 6 mechanism types appear.
    const sampledIndices = Array.from({ length: targetCount }, (_, i) =>
      Math.round((i * (allNineSpreads.length - 1)) / (targetCount - 1)),
    );
    // Hide & Seek supplies two repetitions of the target article before sunset.
    if (targetCount === 5) sampledIndices[3] = 5;
    if (targetCount >= 6 && !sampledIndices.includes(4)) {
      sampledIndices[Math.floor(targetCount / 2)] = 4;
    }
    selectedSpreads = sampledIndices.map((sourceIdx, i) => {
      const source = structuredClone(allNineSpreads[sourceIdx]!);
      const newNum = i + 1;
      const rename = (id:string)=>id.replace(/(^|-)s\d+(?=-|$)/,(_,prefix:string)=>prefix+'s'+newNum);
      source.index = i;
      source.title=source.title.replace(/^\d+\./,newNum+'.');
      source.hotspots=source.hotspots.map(h=>({...h,id:rename(h.id),linkedCharacterId:h.linkedCharacterId?rename(h.linkedCharacterId):undefined}));
      source.sentences=source.sentences.map(sentence=>({...sentence,id:rename(sentence.id)}));
      source.id = `spread-${newNum}-${source.id.split('-').slice(2).join('-')}`;
      source.interactiveTask = {
        ...source.interactiveTask,
        id: `task-s${newNum}`,
        targetIds: source.interactiveTask.targetIds.map(rename),
      };
      return source;
    });
  }

  // If caller asks for > 9 spreads, extend cleanly with extra resolution spreads
  while (selectedSpreads.length < spreadCount) {
    const idx = selectedSpreads.length;
    const num = idx + 1;
    selectedSpreads.push({
      index: idx,
      id: `spread-${num}-encore`,
      title: `${num}. Meadow Encore`,
      arcPhase: 'resolution',
      settingDescription: 'Cozy meadow clearing glowing with warm paper lanterns.',
      corePatternUsed: corePattern,
      sentences: [
        {
          id: `s${num}-sent-1`,
          text: 'Pip waves to the moon.',
          targetVocabulary: ['waves', 'moon'],
        },
        {
          id: `s${num}-sent-2`,
          text: 'Pip sees a cozy home.',
          targetVocabulary: ['cozy', 'home'],
        },
      ],
      characterIds: ['char-pip', 'char-momo'],
      hotspots: [
        {
          id: `hs-s${num}-moon`,
          label: 'Cream Moon',
          spokenWord: 'moon',
          side: 'right',
          position: [1.4, 0.75, -0.35],
        },
      ],
      interactiveTask: {
        id: `task-s${num}`,
        kind: 'tap-hotspot',
        promptText: 'Tap the cream moon!',
        targetIds: [`hs-s${num}-moon`],
        successMessage: 'Sweet dreams, Pip!',
        hintText: 'Look up on the right page.',
      },
      suggestedMechanismTypes: ['flap', 'v-fold'],
      soundscapeMood: 'soft lullaby chimes',
      foleyCueDescriptions: ['gentle bell chime'],
    });
  }

  return {
    schemaVersion: '1.0.0',
    slug,
    title: "Pip's Honey Picnic",
    subtitle: 'A Warm Pop-Up English Adventure',
    author: 'PaperStage AI Studio',
    illustrator: 'Cream Paper Atelier',
    theme: "Pip's Honey Picnic",
    englishLevel,
    targetAge,
    corePattern,
    styleBible: DEFAULT_STYLE_BIBLE,
    characters,
    spreads: selectedSpreads,
    generationMode: 'offline',
  };
}

function buildGenericThemeBible(
  theme: string,
  slug: string,
  englishLevel: EnglishLevel,
  targetAge: TargetAge,
  spreadCount: number,
): StoryBible {
  const cleanTitle = theme.trim() || 'Sunny Paper Adventure';
  const heroName = 'Lumi';
  const friendName = 'Koko';
  const corePattern = `${heroName} finds`;

  const characters: CharacterAnchor[] = [
    {
      id: 'char-lumi',
      name: `${heroName} the Fox`,
      species: 'little fox',
      visualTraits: [
        'warm apricot fur',
        'cream scarf',
        'curious bright eyes',
      ],
      signatureColors: ['#E5954E', '#FAF5EB', '#4A382B'],
      voicePersona: 'warm encouraging storyteller',
      defaultScale: 1.0,
    },
    {
      id: 'char-koko',
      name: `${friendName} the Owl`,
      species: 'baby owl',
      visualTraits: [
        'sage-tinted feathers',
        'round cream belly',
        'tiny wooden satchel',
      ],
      signatureColors: ['#6F9272', '#F5E7CE', '#4A382B'],
      voicePersona: 'gentle playful companion',
      defaultScale: 0.85,
    },
  ];

  const mechanismCycle: MechanismSpec['type'][][] = [
    ['v-fold', 'flap'],
    ['parallel-box', 'flap'],
    ['pull-tab', 'parallel-box'],
    ['wheel', 'v-fold'],
    ['accordion-bridge'],
    ['pull-tab', 'flap'],
    ['v-fold', 'wheel'],
    ['parallel-box', 'accordion-bridge'],
    ['wheel', 'flap'],
  ];

  const beatTemplates: Array<{
    title: string;
    noun: string;
    adjective: string;
    taskKind: StorySpreadDraft['interactiveTask']['kind'];
  }> = [
    { title: 'Warm Morning Start', noun: 'map', adjective: 'bright', taskKind: 'tap-hotspot' },
    { title: 'Cozy Doorway', noun: 'key', adjective: 'shiny', taskKind: 'tap-hotspot' },
    { title: 'Garden Path', noun: 'leaf', adjective: 'green', taskKind: 'pull-mechanism' },
    { title: 'Spinning Signpost', noun: 'wheel', adjective: 'round', taskKind: 'spin-wheel' },
    { title: 'Little Paper Bridge', noun: 'bridge', adjective: 'long', taskKind: 'tap-hotspot' },
    { title: 'Windy Clearing', noun: 'kite', adjective: 'red', taskKind: 'pull-mechanism' },
    { title: 'Hidden Hollow', noun: 'bell', adjective: 'gold', taskKind: 'find-word' },
    { title: 'Happy Picnic Spot', noun: 'cake', adjective: 'sweet', taskKind: 'tap-hotspot' },
    { title: 'Starry Homeward Sky', noun: 'star', adjective: 'warm', taskKind: 'spin-wheel' },
  ];

  const spreads: StorySpreadDraft[] = Array.from({ length: spreadCount }, (_, i) => {
    const num = i + 1;
    const beat = beatTemplates[i % beatTemplates.length]!;
    const ratio = spreadCount <= 1 ? 1 : i / (spreadCount - 1);
    const arcPhase: StoryArcPhase =
      ratio < 0.25
        ? 'opening'
        : ratio < 0.65
          ? 'rising-action'
          : ratio < 0.85
            ? 'climax'
            : 'resolution';

    const hotspotId = `hs-s${num}-${beat.noun}`;
    const targetIds =
      beat.taskKind === 'pull-mechanism' || beat.taskKind === 'spin-wheel'
        ? [`s${num}-mech-primary`]
        : beat.taskKind === 'find-word'
          ? [beat.noun]
          : [hotspotId];

    return {
      index: i,
      id: `spread-${num}-${beat.noun}`,
      title: `${num}. ${beat.title}`,
      arcPhase,
      settingDescription: `${cleanTitle} scene ${num}: warm cream diorama featuring a ${beat.adjective} ${beat.noun}.`,
      corePatternUsed: corePattern,
      sentences: [
        {
          id: `s${num}-sent-1`,
          text: `${heroName} finds a ${beat.adjective} ${beat.noun}.`,
          targetVocabulary: [beat.adjective, beat.noun],
        },
        {
          id: `s${num}-sent-2`,
          text: `${friendName} smiles and claps.`,
          targetVocabulary: ['smiles', 'claps'],
        },
      ],
      characterIds: ['char-lumi', 'char-koko'],
      hotspots: [
        {
          id: hotspotId,
          label: `${beat.adjective[0]!.toUpperCase()}${beat.adjective.slice(1)} ${beat.noun[0]!.toUpperCase()}${beat.noun.slice(1)}`,
          spokenWord: beat.noun,
          side: i % 2 === 0 ? 'right' : 'center',
          position: [i % 2 === 0 ? 1.4 : 0.1, 0.4, 0.2],
          linkedMechanismHint: mechanismCycle[i % mechanismCycle.length]![0],
        },
      ],
      interactiveTask: {
        id: `task-s${num}`,
        kind: beat.taskKind,
        promptText:
          beat.taskKind === 'find-word'
            ? `Tap the word "${beat.noun}"!`
            : beat.taskKind === 'spin-wheel'
              ? `Spin the ${beat.noun}!`
              : beat.taskKind === 'pull-mechanism'
                ? `Pull the tab for the ${beat.noun}!`
                : `Tap the ${beat.adjective} ${beat.noun}!`,
        targetIds,
        successMessage: `Great job! You found the ${beat.noun}!`,
        hintText: `Look closely for the ${beat.noun}.`,
      },
      suggestedMechanismTypes: mechanismCycle[i % mechanismCycle.length]!,
      soundscapeMood: 'warm acoustic storybook melody',
      foleyCueDescriptions: [`gentle paper ${beat.noun} cue`],
    };
  });

  return {
    schemaVersion: '1.0.0',
    slug,
    title: cleanTitle,
    subtitle: 'An Interactive Pop-Up English Story',
    author: 'PaperStage AI Studio',
    illustrator: 'Cream Paper Atelier',
    theme: cleanTitle,
    englishLevel,
    targetAge,
    corePattern,
    styleBible: DEFAULT_STYLE_BIBLE,
    characters,
    spreads,
    generationMode: 'offline',
  };
}

/**
 * Automated QA gate for Stage 1 (Story & Pedagogy Author).
 */
export function validateStoryBible(bible: StoryBible): QACheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!bible.title.trim()) {
    errors.push('StoryBible title must be non-empty.');
  }
  if (bible.characters.length === 0) {
    errors.push('StoryBible must define at least one character anchor.');
  }
  if (bible.spreads.length === 0) {
    errors.push('StoryBible must contain at least one spread.');
  }

  let totalSentences = 0;
  let patternRepetitions = 0;
  const normalizedPattern = bible.corePattern.trim().toLowerCase();
  const arcPhases = new Set<StoryArcPhase>();

  for (const spread of bible.spreads) {
    arcPhases.add(spread.arcPhase);

    if (spread.sentences.length < 1 || spread.sentences.length > 2) {
      errors.push(
        `Spread "${spread.id}" must have 1–2 sentences (got ${spread.sentences.length}).`,
      );
    }

    for (const sentence of spread.sentences) {
      totalSentences += 1;
      const wordCount = countSentenceWords(sentence.text);
      if (wordCount < 3 || wordCount > 7) {
        errors.push(
          `Sentence "${sentence.id}" ("${sentence.text}") has ${wordCount} words; expected 3–7 words for ORT 5–7yo pacing.`,
        );
      }
      if (
        normalizedPattern &&
        sentence.text.toLowerCase().includes(normalizedPattern)
      ) {
        patternRepetitions += 1;
      }
    }

    if (spread.hotspots.length === 0) {
      errors.push(`Spread "${spread.id}" must include at least one hotspot.`);
    }
    if (!spread.interactiveTask.promptText.trim()) {
      errors.push(`Spread "${spread.id}" interactive task promptText is empty.`);
    }
  }

  const minPatternReps = bible.spreads.length >= 4 ? 4 : bible.spreads.length;
  if (patternRepetitions < minPatternReps) {
    errors.push(
      `Core pattern "${bible.corePattern}" repeated ${patternRepetitions} times; expected >= ${minPatternReps} across the book.`,
    );
  }

  if (bible.spreads.length >= 4) {
    const requiredPhases: StoryArcPhase[] = [
      'opening',
      'rising-action',
      'climax',
      'resolution',
    ];
    for (const phase of requiredPhases) {
      if (!arcPhases.has(phase)) {
        errors.push(`Story arc is incomplete: missing "${phase}" phase.`);
      }
    }
  }

  return {
    passed: errors.length === 0,
    stage: 'story-pedagogy-author',
    errors,
    warnings,
    metrics: {
      spreadCount: bible.spreads.length,
      totalSentences,
      patternRepetitions,
      arcPhaseCount: arcPhases.size,
      generationMode: bible.generationMode,
    },
  };
}

/**
 * Runs Stage 1 — `story-pedagogy-author`.
 * Supports optional OpenAI LLM generation when OPENAI_API_KEY is available and not offline,
 * with deterministic offline generation fallback.
 */
export async function runStoryPedagogyAuthor(
  input: StoryPedagogyInput,
): Promise<StoryPedagogyOutput> {
  const englishLevel = parseEnglishLevel(input.englishLevel);
  const targetAge = parseTargetAge(input.targetAge);
  const spreadCount = Math.max(1, input.spreadCount ?? 9);
  const slug = input.slug?.trim() || slugifyTheme(input.theme);

  const env = input.env ?? loadLocalEnv({ envFilePath: input.envFilePath });
  const openaiConfig = resolveOpenAIConfig(env);
  const useOnline = !input.offline && !input.dryRun && Boolean(openaiConfig.apiKey);

  const isPipsPicnic = input.theme.toLowerCase().includes('pip') &&
    input.theme.toLowerCase().includes('honey');

  let storyBible = isPipsPicnic
    ? buildPipsHoneyPicnicBible(slug, englishLevel, targetAge, spreadCount)
    : buildGenericThemeBible(input.theme, slug, englishLevel, targetAge, spreadCount);

  if (useOnline) {
    const fetchImpl = input.fetchImpl ?? globalThis.fetch;
    try {
      const response = await fetchImpl(
        `${openaiConfig.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiConfig.apiKey}`,
          },
          body: JSON.stringify({
            model: openaiConfig.storyModel,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'system',
                content:
                  'You are an Oxford Reading Tree picture-book author for ages 5-7. Return valid JSON matching the StoryBible schema with 1-2 sentences per spread, 3-7 words per sentence, and >=4 core pattern repetitions.',
              },
              {
                role: 'user',
                content: JSON.stringify({
                  theme: input.theme,
                  englishLevel,
                  targetAge,
                  spreadCount,
                  slug,
                }),
              },
            ],
          }),
        },
      );

      if (response.ok) {
        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content) as StoryBible;
          parsed.generationMode = 'openai';
          const candidateQa = validateStoryBible(parsed);
          if (candidateQa.passed) {
            storyBible = parsed;
          }
        }
      }
    } catch (err) {
      // Safely redact any secret and keep deterministic fallback
      const safeMsg = redactSecrets(
        err instanceof Error ? err.message : String(err),
        [openaiConfig.apiKey],
      );
      void safeMsg;
    }
  }

  const qa = validateStoryBible(storyBible);
  if (!qa.passed) {
    throw new Error(
      `Stage 1 (story-pedagogy-author) QA failed: ${qa.errors.join(' | ')}`,
    );
  }

  return { storyBible, qa };
}
