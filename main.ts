// Lanternfall Duels hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ beside this file, and the
// maker's screenshots sit in screenshots/. Handing the entry in means
// copying both into the output directory and writing dossier.json there
// with the vendored make.fun library — the same library, with the same
// caps, that the bounty's gate uses to rebuild and compare it.
//
// Locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function handIn(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });

  const shots = join(repoRoot, 'screenshots');
  if (existsSync(shots)) {
    cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });
  }

  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    `Lanternfall Duels handed in: game/, screenshots/ and dossier.json ` +
    `(${dossier.length} bytes) in ${outputDir}`,
  );
}

handIn();
