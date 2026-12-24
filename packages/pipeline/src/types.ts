import type {
  AudioTrackSpec,
  BookManifest,
  BookTheme,
  CharacterSpec,
  EnglishLevel,
  HotspotSpec,
  InteractiveTaskSpec,
  MechanismSpec,
  PageSide,
  SceneLayerSpec,
  SentenceSpec,
  TargetAge,
  TimelineSpec,
  Vec3,
} from '@paperstage/schema';

export type StoryArcPhase = 'opening' | 'rising-action' | 'climax' | 'resolution';

export interface QACheckResult {
  passed: boolean;
  stage: string;
  errors: string[];
  warnings: string[];
  metrics: Record<string, number | string | boolean>;
}

export interface PipelineOptions {
  theme: string;
  englishLevel: string;
  targetAge?: string | TargetAge;
  spreadCount?: number;
  slug?: string;
  offline?: boolean;
  dryRun?: boolean;
  outputRootDir?: string;
  envFilePath?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

export interface CharacterAnchor {
  id: string;
  name: string;
  species: string;
  visualTraits: string[];
  signatureColors: string[];
  voicePersona: string;
  defaultScale: number;
}

export interface StyleBible {
  aesthetic: string;
  palette: BookTheme;
  paperGrain: string;
  lightingDirection: string;
  lineStyle: string;
  cameraFraming: string;
}

export interface StoryHotspotDraft {
  id: string;
  label: string;
  spokenWord: string;
  side: PageSide;
  position: Vec3;
  linkedMechanismHint?: MechanismSpec['type'];
  linkedCharacterId?: string;
}

export interface StoryTaskDraft {
  id: string;
  kind: InteractiveTaskSpec['kind'];
  promptText: string;
  targetIds: string[];
  successMessage: string;
  hintText: string;
}

export interface StorySpreadDraft {
  index: number;
  id: string;
  title: string;
  arcPhase: StoryArcPhase;
  settingDescription: string;
  corePatternUsed: string;
  sentences: Array<{
    id: string;
    text: string;
    targetVocabulary: string[];
  }>;
  characterIds: string[];
  hotspots: StoryHotspotDraft[];
  interactiveTask: StoryTaskDraft;
  suggestedMechanismTypes: MechanismSpec['type'][];
  soundscapeMood: string;
  foleyCueDescriptions: string[];
}

export interface StoryBible {
  schemaVersion: '1.0.0';
  slug: string;
  title: string;
  subtitle: string;
  author: string;
  illustrator: string;
  theme: string;
  englishLevel: EnglishLevel;
  targetAge: TargetAge;
  corePattern: string;
  styleBible: StyleBible;
  characters: CharacterAnchor[];
  spreads: StorySpreadDraft[];
  generationMode: 'openai' | 'offline';
}

export interface PropGlbSpec {
  id: string;
  name: string;
  src: string;
  triangleCount: number;
  maxTriangleBudget: number;
  offlineFallback: boolean;
}

export interface CharacterArtSpec {
  characterId: string;
  name: string;
  sheetSrc: string;
  visualPrompt: string;
  signatureColors: string[];
  offlineFallback: boolean;
}

export interface SpreadVisualAssets {
  spreadIndex: number;
  spreadId: string;
  leftPageColor: string;
  rightPageColor: string;
  sceneLayers: SceneLayerSpec[];
  propGlbs: PropGlbSpec[];
  consistencyScore: number;
  attemptsUsed: number;
}

export interface VisualAssetPackage {
  styleBible: StyleBible;
  coverArtSrc: string;
  characterArtSpecs: CharacterArtSpec[];
  spreads: SpreadVisualAssets[];
  qa: QACheckResult;
}

export interface AmbientMotionSpec {
  swayAmplitudeDeg: number;
  swayPeriodMs: number;
  paperBreathingScale: number;
  particleStyle: 'sun-motes' | 'pollen' | 'fireflies' | 'butterflies' | 'none';
}

export interface SpreadPopupMotion {
  spreadIndex: number;
  spreadId: string;
  mechanisms: MechanismSpec[];
  characters: CharacterSpec[];
  hotspots: HotspotSpec[];
  ambientMotion: AmbientMotionSpec;
  estimatedGpuMemoryMb: number;
}

export interface PopupMotionPackage {
  spreads: SpreadPopupMotion[];
  distinctMechanismTypes: MechanismSpec['type'][];
  maxSlidingWindowGpuMb: number;
  qa: QACheckResult;
}

export interface GeneratedAudioAsset {
  trackId: string;
  role: AudioTrackSpec['role'];
  relativePath: string;
  publicSrc: string;
  durationMs: number;
  provider: 'openai' | 'offline-fallback';
  model?: string;
  mimeType: string;
  offlineFallback: boolean;
  buffer?: Uint8Array;
}

export interface SpreadAudioTimeline {
  spreadIndex: number;
  spreadId: string;
  sentences: SentenceSpec[];
  audioTracks: AudioTrackSpec[];
  autoPlayTimeline: TimelineSpec;
  interactiveTask: InteractiveTaskSpec;
  hotspots: HotspotSpec[];
  generatedAssets: GeneratedAudioAsset[];
}

export interface AudioTimelinePackage {
  provider: 'openai' | 'offline-fallback';
  bgmAsset: GeneratedAudioAsset;
  spreads: SpreadAudioTimeline[];
  qa: QACheckResult;
}

export interface BookshelfEntry {
  slug: string;
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  ortStage: number;
  cefr: EnglishLevel['cefr'];
  targetAge: TargetAge;
  spreadCount: number;
  coverColor: string;
  manifestPath: string;
  generatedAt: string;
  offlineFallback: boolean;
}

export interface BookshelfIndex {
  schemaVersion: '1.0.0';
  updatedAt: string;
  books: BookshelfEntry[];
}

export interface ViewportVerificationCheck {
  viewport: { width: number; height: number; deviceName: string };
  safeAreaCompliant: boolean;
  minTouchTargetPx: number;
  coverInteractiveReady: boolean;
  spreadCountVerified: number;
  slidingWindowMaxSpreads: number;
  maxSlidingWindowGpuMb: number;
  allAssetsVerifiedOrFallback: boolean;
  missingAssets: string[];
  schemaValid: boolean;
}

export interface VerificationReport {
  schemaVersion: '1.0.0';
  slug: string;
  bookId: string;
  verifiedAt: string;
  passed: boolean;
  ipadLandscapeCheck: ViewportVerificationCheck;
  stageQaSummary: Record<string, QACheckResult>;
}

export interface PipelineRunResult {
  slug: string;
  outputDir: string;
  manifestPath: string;
  bookshelfIndexPath: string;
  verificationReportPath: string;
  storyBible: StoryBible;
  visualAssets: VisualAssetPackage;
  popupMotion: PopupMotionPackage;
  audioTimeline: AudioTimelinePackage;
  manifest: BookManifest;
  verificationReport: VerificationReport;
}
