#!/usr/bin/env node
/**
 * Gera um APK novo do Hora Marcada e o salva em builds/hora-marcada-<versão>.apk.
 *
 *   npm run release          sobe o patch (0.1.0 -> 0.1.1) e o versionCode, e roda o
 *                            workflow .eas/workflows/apk.yml (repack quando o nativo
 *                            não mudou, build completo quando mudou)
 *   npm run release -- --minor   sobe o número do meio (0.1.3 -> 0.2.0)
 *   npm run release -- --full    força o build completo, sem tentar o repack
 *   npm run release -- --repack-of <build id>
 *                            reempacota esse build sem olhar o fingerprint
 *                            (.eas/workflows/repack.yml); só quando se sabe que
 *                            o nativo não mudou
 *
 * Se o build falhar, a versão volta ao que era: um número só é gasto quando sai APK.
 */
import { Buffer } from 'node:buffer';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP_JSON = join(ROOT, 'app.json');
const BUILDS_DIR = join(ROOT, 'builds');
const full = process.argv.includes('--full');
const minorBump = process.argv.includes('--minor');
const repackIndex = process.argv.indexOf('--repack-of');
const repackOf = repackIndex >= 0 ? process.argv[repackIndex + 1] : null;
if (repackIndex >= 0 && !repackOf) {
  console.error('Uso: npm run release -- --repack-of <build id>');
  process.exit(1);
}

function eas(args) {
  // Uma linha de comando só, pelo shell: é como o Windows acha o npx.cmd. Nenhum
  // argumento aqui tem espaço, então juntar com espaço não muda o significado.
  return execSync(['npx', 'eas-cli@latest', ...args].join(' '), {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** O --json do EAS às vezes vem precedido de avisos; pega do primeiro { ou [ em diante. */
function parseJson(output) {
  const start = output.search(/^[[{]/m);
  if (start < 0) throw new Error(`O EAS não devolveu JSON:\n${output}`);
  return JSON.parse(output.slice(start));
}

function bump(version) {
  const [major, minor, patch] = version.split('.').map(Number);
  return minorBump ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}

const original = readFileSync(APP_JSON, 'utf8');
const config = JSON.parse(original);
const previous = config.expo.version;
const version = bump(previous);
const versionCode = (config.expo.android.versionCode ?? 0) + 1;
config.expo.version = version;
config.expo.android.versionCode = versionCode;
writeFileSync(APP_JSON, `${JSON.stringify(config, null, 2)}\n`);
console.log(`Versão ${previous} -> ${version} (versionCode ${versionCode})`);

try {
  const startedAt = Date.now();
  if (repackOf) {
    console.log(`Repack do build ${repackOf}...`);
    eas(['workflow:run', '.eas/workflows/repack.yml', '-F', `build_id=${repackOf}`, '--non-interactive', '--wait', '--json']);
  } else if (full) {
    console.log('Build completo (preview)...');
    eas(['build', '-p', 'android', '--profile', 'preview', '--non-interactive', '--wait', '--json']);
  } else {
    console.log('Rodando o workflow (repack se o nativo não mudou)...');
    eas(['workflow:run', '.eas/workflows/apk.yml', '--non-interactive', '--wait', '--json']);
  }

  // Tanto o repack quanto o build completo deixam um build novo na lista do projeto.
  const builds = parseJson(
    eas(['build:list', '--platform', 'android', '--limit', '5', '--non-interactive', '--json']),
  );
  const build = builds.find(
    (b) =>
      b.status === 'FINISHED' &&
      b.appVersion === version &&
      new Date(b.createdAt).getTime() >= startedAt - 60_000,
  );
  if (!build?.artifacts?.buildUrl) {
    throw new Error(`Nenhum build terminado com a versão ${version} apareceu na lista.`);
  }

  mkdirSync(BUILDS_DIR, { recursive: true });
  const file = join(BUILDS_DIR, `hora-marcada-${version.replaceAll('.', '')}.apk`);
  const response = await fetch(build.artifacts.buildUrl);
  if (!response.ok) throw new Error(`Download falhou: HTTP ${response.status}`);
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));

  console.log(`\nPronto: ${file}`);
  console.log(`Link: ${build.artifacts.buildUrl}`);
} catch (error) {
  writeFileSync(APP_JSON, original);
  console.error(`\nFalhou; a versão voltou para ${previous}.`);
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
