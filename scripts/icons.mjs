#!/usr/bin/env node
/**
 * Gera todos os ícones e a imagem de carregamento a partir de um desenho só, em vetor,
 * com as cores de src/theme.ts.
 *
 *   node scripts/icons.mjs
 *
 * Usa o Chrome (ou o Edge) instalado para transformar o SVG em PNG, sem dependência
 * nova. Se ele não estiver no lugar padrão, defina CHROME_PATH. O desenho segue
 * assets/brand/logo-original.png, na mesma grade de 1254 px.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((path) => path && existsSync(path));
if (!CHROME) throw new Error('Chrome não encontrado; defina CHROME_PATH.');

// As cores são as de `palette` em src/theme.ts.
const COLORS = { main: '#EDE9F7', cells: '#5B3FD9', rays: '#A78BFF', check: '#3DDC97' };
// O Android pinta o ícone monocromático com a cor do sistema: só a transparência conta.
const MONO = { main: '#FFF', cells: 'rgba(255,255,255,.5)', rays: '#FFF', check: '#FFF' };

// Centro do desenho e raio do círculo que o contém inteiro.
const CENTER = [641, 620];
const RADIUS = 465;

/** Um sino: círculo cortado por um arco concêntrico ao relógio. */
const bell = (() => {
  const [cx, cy, r] = [372, 430, 98];
  const [ox, oy, R] = [532, 627, 285];
  const d = Math.hypot(ox - cx, oy - cy);
  const a = (r * r - R * R + d * d) / (2 * d);
  const h = Math.sqrt(r * r - a * a);
  const [ux, uy] = [(ox - cx) / d, (oy - cy) / d];
  const p = [cx + a * ux - h * uy, cy + a * uy + h * ux];
  const q = [cx + a * ux + h * uy, cy + a * uy - h * ux];
  return `M${p} A${r} ${r} 0 1 1 ${q} A${R} ${R} 0 0 0 ${p}Z`;
})();

const mark = (c) => `
  <defs>
    <mask id="clock" maskUnits="userSpaceOnUse" x="0" y="0" width="1254" height="1254">
      <rect width="1254" height="1254" fill="#fff"/>
      <rect x="635" y="592" width="400" height="349" rx="69"/>
      <path d="M758 591V640M912 591V640" stroke="#000" stroke-width="72" stroke-linecap="round"/>
    </mask>
    <mask id="calendar" maskUnits="userSpaceOnUse" x="0" y="0" width="1254" height="1254">
      <rect width="1254" height="1254" fill="#fff"/>
      <path d="M678 688H992V865a30 30 0 0 1-30 30H708a30 30 0 0 1-30-30Z"/>
      <path d="M758 591V640M912 591V640" stroke="#000" stroke-width="70" stroke-linecap="round"/>
    </mask>
    <mask id="cells" maskUnits="userSpaceOnUse" x="0" y="0" width="1254" height="1254">
      <rect width="1254" height="1254" fill="#fff"/>
      <path d="M877 811L903 839L958 778" fill="none" stroke="#000" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>
    </mask>
  </defs>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g mask="url(#clock)" stroke="${c.main}">
      <g fill="${c.main}" stroke-width="20">
        <path d="${bell}"/>
        <path d="${bell}" transform="matrix(-1 0 0 1 1064 0)"/>
      </g>
      <path d="M505 352H559" stroke-width="36"/>
      <path d="M532 352V400" stroke-width="26" stroke-linecap="butt"/>
      <circle cx="532" cy="627" r="217" stroke-width="41"/>
      <path d="M380 796L340 834" stroke-width="44"/>
      <path d="M532 465V488M532 765V788M366 628H394" stroke-width="24"/>
      <path d="M532 634V545" stroke-width="33"/>
      <path d="M532 634L616 682" stroke-width="29"/>
      <circle cx="532" cy="634" r="34" fill="${c.main}" stroke="none"/>
    </g>
    <rect x="652" y="609" width="366" height="315" rx="52" fill="${c.main}" mask="url(#calendar)"/>
    <path d="M758 591V640M912 591V640" stroke="${c.main}" stroke-width="38"/>
    <g mask="url(#cells)" fill="${c.cells}">
      ${[[710, 722], [803, 722], [896, 722], [710, 808], [803, 808]]
        .map(([x, y]) => `<rect x="${x}" y="${y}" width="64" height="57" rx="14"/>`)
        .join('')}
    </g>
    <path d="M877 811L903 839L958 778" stroke="${c.check}" stroke-width="29"/>
    <path d="M885 332L850 401M963 418L900 453" stroke="${c.rays}" stroke-width="31"/>
  </g>`;

const BACKGROUND = `
  <defs><radialGradient id="ink" cx=".5" cy=".45" r=".75">
    <stop offset="0" stop-color="#241C42"/><stop offset="1" stop-color="#0B0716"/>
  </radialGradient></defs>
  <rect width="1024" height="1024" fill="url(#ink)"/>`;

/** O desenho centralizado em 1024x1024, cabendo num círculo de raio `radius`. */
const placed = (colors, radius) => {
  const s = radius / RADIUS;
  return `<g transform="translate(512 512) scale(${s}) translate(${-CENTER[0]} ${-CENTER[1]})">${mark(colors)}</g>`;
};

// No ícone adaptável o Android só garante o círculo central de 66 dos 108 dp.
const SAFE = (1024 * 33) / 108;

const OUTPUTS = {
  'icon.png': [1024, BACKGROUND + placed(COLORS, 420)],
  'android-icon-background.png': [1024, BACKGROUND],
  'android-icon-foreground.png': [1024, placed(COLORS, SAFE)],
  'android-icon-monochrome.png': [1024, placed(MONO, SAFE)],
  'splash-icon.png': [1024, placed(COLORS, 500)],
  'favicon.png': [48, `<rect width="1024" height="1024" rx="220" fill="#120E22"/>${placed(COLORS, 480)}`],
};

const svg = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`;

const temp = mkdtempSync(join(tmpdir(), 'hora-icons-'));
try {
  await Promise.all(
    Object.entries(OUTPUTS).map(async ([name, [size, body]]) => {
      const page = join(temp, `${name}.html`);
      writeFileSync(page, `<!doctype html><style>*{margin:0}svg{display:block}</style>${svg(size, body)}`);
      await run(CHROME, [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
        '--default-background-color=00000000', `--user-data-dir=${join(temp, `profile-${name}`)}`,
        `--window-size=${size},${size}`, `--screenshot=${join(ASSETS, name)}`, pathToFileURL(page).href,
      ], { timeout: 60_000 });
      console.log(name);
    }),
  );
  writeFileSync(join(ASSETS, 'brand', 'logo.svg'), `${svg(1024, OUTPUTS['icon.png'][1])}\n`);
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
