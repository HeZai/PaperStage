import { pathToFileURL } from 'node:url';
import { redactSecrets } from './env.ts';
import { runBookPipeline } from './pipeline.ts';
import type { PipelineOptions } from './types.ts';

export interface ParsedCliArgs {
  help: boolean;
  options: PipelineOptions;
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  let theme = "Pip's Honey Picnic";
  let englishLevel = 'ort-stage-1-plus';
  let targetAge = '5-7';
  let spreadCount = 9;
  let slug: string | undefined;
  let offline = false;
  let dryRun = false;
  let outputRootDir: string | undefined;
  let envFilePath: string | undefined;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--theme' && argv[i + 1]) {
      theme = argv[++i]!;
    } else if (arg === '--level' && argv[i + 1]) {
      englishLevel = argv[++i]!;
    } else if (arg === '--age' && argv[i + 1]) {
      targetAge = argv[++i]!;
    } else if (arg === '--spreads' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i]!, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        spreadCount = parsed;
      }
    } else if (arg === '--slug' && argv[i + 1]) {
      slug = argv[++i]!;
    } else if (arg === '--output-dir' && argv[i + 1]) {
      outputRootDir = argv[++i]!;
    } else if (arg === '--env-file' && argv[i + 1]) {
      envFilePath = argv[++i]!;
    } else if (arg === '--offline') {
      offline = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    }
  }

  return {
    help,
    options: {
      theme,
      englishLevel,
      targetAge,
      spreadCount,
      slug,
      offline,
      dryRun,
      outputRootDir,
      envFilePath,
    },
  };
}

function printUsage(): void {
  console.log(`PaperStage 5-Stage AI Book Production Pipeline (Local CLI)

Usage:
  npm run generate:book -- [options]

Options:
  --theme <string>       Story theme (default: "Pip's Honey Picnic")
  --level <string>       ORT / CEFR level (default: "ort-stage-1-plus")
  --age <string>         Target age range (default: "5-7")
  --spreads <number>     Number of spreads to generate (default: 9)
  --slug <string>        Custom output directory slug
  --output-dir <path>    Override output root directory (default: apps/web/public/books)
  --env-file <path>      Optional path to .env.local file
  --offline              Force deterministic offline synthesis (no API calls)
  --dry-run              Validate all 5 stages without writing files to disk
  -h, --help             Show this help message
`);
}

export async function runCli(argv: string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseCliArgs(argv);
  if (parsed.help) {
    printUsage();
    return 0;
  }

  try {
    const result = await runBookPipeline(parsed.options);
    const modeLabel =
      result.audioTimeline.provider === 'openai'
        ? 'OpenAI live audio'
        : 'deterministic offline fallback';

    console.log(
      `[PaperStage Pipeline] Successfully generated "${result.manifest.title}" (${result.manifest.spreads.length} spreads, ${modeLabel})`,
    );
    console.log(`  Slug:       ${result.slug}`);
    console.log(`  Manifest:   ${result.manifestPath}`);
    console.log(`  Bookshelf:  ${result.bookshelfIndexPath}`);
    console.log(`  Report:     ${result.verificationReportPath}`);
    console.log(
      `  GPU Peak:   ${result.popupMotion.maxSlidingWindowGpuMb} MB / 250 MB sliding window`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[PaperStage Pipeline] Error: ${redactSecrets(message)}`);
    return 1;
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  runCli().then((code) => {
    process.exitCode = code;
  });
}
