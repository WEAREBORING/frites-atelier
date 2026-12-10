// Maakt ../world.svg: wereldkaart (Natural Earth 1, countries-110m, zonder Antarctica, 1200 x 560) met per land data-iso.
// Gebruik: npm install && npm run build (in deze map).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import countries from 'i18n-iso-countries';

const require = createRequire(import.meta.url);
const topo = require('world-atlas/countries-110m.json');
const W = 1200, H = 560;

const fc = feature(topo, topo.objects.countries);
fc.features = fc.features.filter(f => f.properties.name !== 'Antarctica');
const proj = geoNaturalEarth1().fitExtent([[0, 0], [W, H]], fc);
const path = geoPath(proj).digits(1); // coördinaten op één decimaal
const n1 = v => Math.round(v * 10) / 10;

// Kleine landen die in 110m ontbreken: een rondje op [lat, lng]
const SMALL = {
  HK: [22.32, 114.17], SG: [1.35, 103.82], CW: [12.17, -68.99], MT: [35.94, 14.38], LU: [49.61, 6.13],
  MO: [22.2, 113.54], BH: [26.07, 50.55], AW: [12.52, -69.97], MC: [43.74, 7.42], AD: [42.51, 1.52],
  LI: [47.17, 9.55], SM: [43.94, 12.46], BB: [13.19, -59.54]
};

const seen = new Set();
const shapes = fc.features.map(f => {
  const iso = f.id && countries.numericToAlpha2(f.id);
  const d = path(f);
  if (!d) return '';
  let tip = '';
  // Land in meerdere delen (Frankrijk met Frans-Guyana, VS met Alaska): de tooltip boven het grootste deel
  if (iso && f.geometry.type === 'MultiPolygon') {
    const parts = f.geometry.coordinates.map(c => ({ type: 'Polygon', coordinates: c }));
    const big = parts.reduce((a, b) => (path.area(b) > path.area(a) ? b : a));
    const [[x0, y0], [x1]] = path.bounds(big), [[X0, Y0], [X1]] = path.bounds(f);
    const x = (x0 + x1) / 2;
    if (Math.abs(x - (X0 + X1) / 2) > 4 || Math.abs(y0 - Y0) > 4) tip = ` data-tip="${n1(x)},${n1(y0)}"`;
  }
  if (iso) seen.add(iso);
  return `<path${iso ? ` data-iso="${iso}"` : ''}${tip} d="${d}"/>`;
});
const dots = Object.entries(SMALL).filter(([iso]) => !seen.has(iso)).map(([iso, [lat, lng]]) => {
  const [x, y] = proj([lng, lat]);
  return `<circle data-iso="${iso}" cx="${n1(x)}" cy="${n1(y)}" r="3.5"/>`;
});

// Kleuren via de variabelen van de site (met dezelfde waarden als terugval); standen via data-f-available en data-f-selected
const css = [
  '[data-f-world] path,[data-f-world] circle{fill:var(--color--navy-land,#2b3350);stroke:var(--color--brand,#131c3b);stroke-width:.6;transition:fill .2s,fill-opacity .2s}',
  '[data-f-world] circle{display:none}',
  '[data-f-world] circle[data-f-available]{display:inline}',
  '[data-f-world] [data-f-available]{fill:var(--color--neutral-100,#faf3e4);cursor:pointer}',
  '[data-f-world] [data-f-available]:hover{fill:var(--color--gold-100,#dfaf50);fill-opacity:.7}',
  '[data-f-world] [data-f-available][data-f-selected]{fill:var(--color--gold-100,#dfaf50);fill-opacity:1}'
].join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" data-f-world="" viewBox="0 0 ${W} ${H}" width="100%" height="100%" role="img" aria-label="World map of the countries where Frites Atelier is available"><style>${css}</style>\n${shapes.filter(Boolean).join('\n')}\n${dots.join('\n')}\n</svg>\n`;
fs.writeFileSync(new URL('../world.svg', import.meta.url), svg);

// Controle: elke ISO-code één keer, en de kleine landen erin
const isos = [...svg.matchAll(/data-iso="(\w\w)"/g)].map(m => m[1]);
console.assert(isos.length === new Set(isos).size, 'dubbele ISO-code');
for (const k of ['NL', 'BE', 'IS', 'FR', 'US', ...Object.keys(SMALL)]) console.assert(isos.includes(k), 'ontbreekt: ' + k);
console.log(`world.svg: ${isos.length} landen met ISO-code (${dots.length} rondjes), ${(svg.length / 1024).toFixed(1)} kB`);
