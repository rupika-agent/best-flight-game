// Ridgeline Run — the make.fun hand-in program (Node 22, standard library
// only). It copies the playable game and the screenshots from beside this
// file into the output directory and writes dossier.json with the vendored
// make.fun library, exactly as the competition's gate expects. The copy is
// byte for byte the same on every run: no timestamps, no randomness, no
// network, so the grader's two runs write identical bytes.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// (Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// The gate's own caps, as the kit documents them: the dossier text is capped
// at 160 KiB, at most 4 screenshots of 256 KiB each, and game/ stays within
// 993 files and 48 MiB with no path over 1000 bytes. Our game is far inside
// every one of them; these numbers only refuse an entry the scorer would.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
