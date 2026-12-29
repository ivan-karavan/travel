import { readFile, writeFile, mkdir, readdir, access, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import plannerCore from '../assets/planner-core.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const jsonForHtml = (value, indent) => JSON.stringify(value, null, indent).replace(/</g, '\\u003c');
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

function foodMapRow(place) {
  const score = place.tabelog_score ? ' · TB ' + escape(place.tabelog_score) : '';
  const area = place.area ? `<br><span class="small">${escape(place.area)}</span>` : '';
  const menu = place.specialty ? `${escape(place.specialty)} · <span lang="ja">${escape(place.menu_ja)}</span><br>` : '';
  return `<tr data-food-pin="${escape(place.id)}"><td>${escape(plannerCore.cityName(place.city))}${area}</td><td><a href="${escape(place.google_maps_url)}" target="_blank" rel="noopener">${escape(place.name)}</a><br><span class="small">${escape(place.name_ja)}${score}</span></td><td>${menu}${escape(place.budget_jpy_text)}<br><span class="small">${escape(place.notes)}</span></td></tr>`;
}

function foodCsv(places) {
  const header = '\uFEFFНазвание,Место,Город,Тип,Приоритет,Бюджет на человека / единица,Tabelog,Ограничения,Google Maps,Источник отзывов,Официальный сайт,Район,Что попробовать,В меню,Источник о блюде';
  const cell = value => /[",\r\n]/.test(value) ? '"' + String(value).replaceAll('"','""') + '"' : value;
  const rows = places.map(place => [
    [place.name,place.name_ja].filter(Boolean).join(' / '), place.location_query, plannerCore.cityName(place.city),
    place.category, place.priority, place.budget_jpy_text, place.tabelog_score, place.notes,
    place.google_maps_url, place.tabelog_url, place.official_url,
    place.area, place.specialty, place.menu_ja, place.menu_source
  ].map(cell).join(','));
  return [header,...rows,''].join('\n');
}

export async function build({ rootDir = projectRoot, outputDir = resolve(rootDir, 'dist') } = {}) {
  const canonicalPath = resolve(rootDir, 'japan-2027.html');
  const source = await readFile(canonicalPath, 'utf8');
  let html = source;
  let schedule, places;
  for (const [id, file] of [['places', 'japan-food-places.json'], ['walks', 'japan-daily-walks.json'], ['schedule', 'japan-day-schedule.json'], ['reference', 'japan-reference.json'], ['city-atlas', 'japan-city-atlas.json'], ['food-guide', 'japan-food-guide.json']]) {
    const data = JSON.parse(await readFile(resolve(rootDir, 'maps', file), 'utf8'));
    if (id === 'schedule') {
      schedule = data;
      for (const day of data.days) for (const variant of day.variants) plannerCore.summarizeTiming(variant);
    }
    if (id === 'places') {
      if (data.count !== data.places.length) throw new Error('Food map count differs from actual places');
      places = data.places;
    }
    const expression = new RegExp('(<script id="' + id + '-data" type="application/json">)[\\s\\S]*?(</script>)');
    if (!expression.test(html)) throw new Error('Missing embedded dataset: ' + id);
    const serialized = jsonForHtml(data, 2);
    html = html.replace(expression, (_match, start, end) => start + '\n' + serialized + '\n' + end);
  }
  html = html.replace(/(<details id="food-map-points">[\s\S]*?<tbody>)[\s\S]*?(<\/tbody>)/,
    (_, start, end) => start + places.map(foodMapRow).join('') + end);
  html = html.replace(/(<section[^>]*id="route"[^>]*>[\s\S]*?<table[^>]*>)([\s\S]*?)(<\/table>)/, (_match, start, table, end) => {
    table = table.replace(/<th data-timing-column>[\s\S]*?<\/th>/g, '').replace(/<td data-timing-date="[^"]+">[\s\S]*?<\/td>/g, '');
    table = table.replace(/(<thead>[\s\S]*?)(<\/tr>)/, '$1<th data-timing-column>Время программы</th>$2');
    let index = 0;
    table = table.replace(/(<tbody>)([\s\S]*?)(<\/tbody>)/, (_body, open, rows, close) => open + rows.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/g, row => {
      const day = schedule.days[index++];
      if (!day) throw new Error('Route schedule has fewer days than the canonical plan');
      const text = day.variants.map(variant => {
        const total = plannerCore.summarizeTiming(variant);
        const window = variant.blocks[0]?.at && variant.finish
          ? variant.blocks[0].at + '–' + variant.finish + (variant.arrival ? ' · ' + variant.arrival : '')
          : '≈ ' + plannerCore.formatDuration(total.total, true);
        return '<p><strong>' + escape(variant.label) + ': ' + escape(window) + '</strong><br>' + escape(variant.free_time) + '</p>';
      }).join('');
      let column = 0;
      row = row.replace(/<td\b([^>]*)>[\s\S]*?<\/td>/g, (cell, attrs) => ++column === 3 ? '<td' + attrs + '>' + day.variants.map(variant => '<p><strong>' + escape(variant.label) + '.</strong> ' + escape(variant.summary) + '</p>').join('') + '</td>' : cell);
      return row.replace('</tr>', '<td data-timing-date="' + day.date + '">' + text + '</td></tr>');
    }) + close);
    if (index !== schedule.days.length) throw new Error('Route schedule day count differs from the canonical plan');
    return start + table + end;
  });
  if (html !== source) await writeFile(canonicalPath, html);
  const csvPath = resolve(rootDir, 'maps/japan-food-places.csv');
  const csv = foodCsv(places);
  const savedCsv = await readFile(csvPath, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (csv !== savedCsv) await writeFile(csvPath, csv);
  // Keep the editable plan readable. Only compact the copy sent to the browser.
  const productionHtml = html.replace(/(<script id="[^"]+" type="application\/json">)([\s\S]*?)<\/script>/g,
    (_, start, json) => start + jsonForHtml(JSON.parse(json)) + '</script>');
  const manifest = JSON.parse(await readFile(resolve(rootDir, 'manifest.webmanifest'), 'utf8'));
  for (const icon of manifest.icons || []) {
    if (typeof icon.src !== 'string' || icon.src.startsWith('/') || icon.src.split('/').includes('..') || /^[a-z]+:/i.test(icon.src)) throw new Error('Invalid PWA icon path');
    await access(resolve(rootDir, icon.src)).catch(() => { throw new Error('Missing PWA asset: ' + icon.src); });
  }
  const files = ['index.html', 'japan-2027.html', 'manifest.webmanifest'];
  for (const directory of ['assets', 'maps', 'icons']) {
    const entries = await readdir(resolve(rootDir, directory), { recursive: true, withFileTypes: true });
    for (const entry of entries) if (entry.isFile()) {
      const parent = entry.parentPath || entry.path;
      const relative = resolve(parent, entry.name).slice(resolve(rootDir).length + 1).replaceAll('\\', '/');
      files.push(relative);
    }
  }
  files.sort();
  const worker = await readFile(resolve(rootDir, 'pwa/worker.js'), 'utf8');
  const hash = createHash('sha256').update(worker);
  const contents = new Map();
  for (const file of files) {
    let data = file === 'japan-2027.html' ? Buffer.from(productionHtml) : await readFile(resolve(rootDir, file));
    if (file.startsWith('maps/') && file.endsWith('.json')) data = Buffer.from(JSON.stringify(JSON.parse(data)));
    contents.set(file, data);
    hash.update(file).update(data);
  }
  const version = hash.digest('hex').slice(0, 16);
  const integrities = {};
  await rm(outputDir, { recursive: true, force: true });
  for (const [file, data] of contents) {
    const target = resolve(outputDir, file);
    await mkdir(dirname(target), { recursive: true });
    const output = file.endsWith('.html') ? Buffer.from(data.toString().replace('name="app-build" content="development"', 'name="app-build" content="' + version + '"')) : data;
    integrities[file] = 'sha256-' + createHash('sha256').update(output).digest('base64');
    await writeFile(target, output);
  }
  await writeFile(resolve(outputDir, 'sw.js'), worker.replace('"__BUILD_VERSION__"', JSON.stringify(version)).replace('/*__CORE_ASSETS__*/ []', JSON.stringify(files)).replace('/*__CORE_INTEGRITY__*/ {}', JSON.stringify(integrities)));
  await writeFile(resolve(outputDir, '.nojekyll'), '');
  return { outputDir, entry: resolve(outputDir, 'index.html'), version };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await build();
  console.log('Static application built: ' + result.outputDir);
}
