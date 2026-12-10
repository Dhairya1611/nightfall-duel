import { readFileSync, writeFileSync } from 'node:fs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const embeddedImage = (name, type) => `data:image/${type};base64,${readFileSync(new URL(name, import.meta.url)).toString('base64')}`;

let html = read('index.html')
  .replace('  <link rel="manifest" href="manifest.json">\n', '')
  .replace('href="icon-192.png"', () => `href="${embeddedImage('icon-192.png', 'png')}"`)
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${read('styles.css')}</style>`)
  .replace('    <footer>Nightfall Duel <a id="download" href="Nightfall-Duel.html" download hidden>Download offline game</a></footer>', '    <footer>Nightfall Duel</footer>')
  .replace('  <script src="combat.js"></script>', () => `  <script>window.NIGHTFALL_ARENA = ${JSON.stringify(embeddedImage('ember-gate.jpg', 'jpeg'))};</script>\n  <script>\n${read('combat.js')}</script>`);
for (const filename of ['render.js', 'game.js']) {
  html = html.replace(`<script src="${filename}"></script>`, () => `<script>\n${read(filename)}</script>`);
}
writeFileSync(new URL('Nightfall-Duel.html', import.meta.url), html);
