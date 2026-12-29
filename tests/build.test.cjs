const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, writeFile, readFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { createHash } = require('node:crypto');

async function fixture() {
  const rootDir = await mkdtemp(join(tmpdir(), 'japan-build-'));
  for (const dir of ['maps', 'assets', 'icons', 'pwa']) await mkdir(join(rootDir, dir));
  const places = { count: 1, places: [{ name: '</script><img src=x onerror=alert(1)>', id: 'one' }] };
  await writeFile(join(rootDir, 'maps/japan-food-places.json'), JSON.stringify(places));
  await writeFile(join(rootDir, 'maps/japan-daily-walks.json'), JSON.stringify({ segments: [] }));
  await writeFile(join(rootDir, 'maps/japan-day-schedule.json'), JSON.stringify({ days: [], segments: {} }));
  await writeFile(join(rootDir, 'maps/japan-reference.json'), '{}');
  await writeFile(join(rootDir, 'maps/japan-city-atlas.json'), JSON.stringify({cities:[]}));
  await writeFile(join(rootDir, 'maps/japan-food-guide.json'), JSON.stringify({categories:[],dishes:[],sources:[]}));
  await writeFile(join(rootDir, 'assets/app.js'), 'window.applicationReady = true;');
  await writeFile(join(rootDir, 'icons/icon-192.png'), 'fixture icon');
  await writeFile(join(rootDir, 'icons/apple-touch-icon.png'), 'fixture apple icon');
  await writeFile(join(rootDir, 'manifest.webmanifest'), JSON.stringify({ id: '/travel/', icons: [{ src: 'icons/icon-192.png' }] }));
  await writeFile(join(rootDir, 'pwa/worker.js'), 'const VERSION = "__BUILD_VERSION__";\nconst CORE_ASSETS = /*__CORE_ASSETS__*/ [];\nconst CORE_INTEGRITY = /*__CORE_INTEGRITY__*/ {};');
  const head = '<meta name="app-build" content="development">';
  await writeFile(join(rootDir, 'index.html'), head + '<a href="japan-2027.html">Open</a>');
  await writeFile(join(rootDir, 'japan-2027.html'), head + '<h1>Plan</h1><script id="places-data" type="application/json">{}</script><script id="walks-data" type="application/json">{}</script><script id="schedule-data" type="application/json">{}</script><script id="reference-data" type="application/json">{}</script><script id="city-atlas-data" type="application/json">{}</script><script id="food-guide-data" type="application/json">{}</script>');
  return { rootDir, places };
}

test('build synchronizes map data, escapes HTML boundaries and ships every required asset', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir, places } = await fixture();
  try {
    const result = await build({ rootDir });
    const html = await readFile(join(rootDir, 'dist/japan-2027.html'), 'utf8');
    const embedded = html.match(/<script id="places-data"[^>]*>([\s\S]*?)<\/script>/)[1];
    assert.deepEqual(JSON.parse(embedded), places);
    assert.equal(html.includes('<img src=x'), false);
    assert.equal(await readFile(join(rootDir, 'dist/assets/app.js'), 'utf8'), 'window.applicationReady = true;');
    assert.equal(result.entry, join(rootDir, 'dist/index.html'));
    const source = await readFile(join(rootDir, 'japan-2027.html'), 'utf8');
    assert.deepEqual(JSON.parse(source.match(/<script id="places-data"[^>]*>([\s\S]*?)<\/script>/)[1]), places);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('one place edit reaches the offline table and My Maps CSV with the right quoting', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir, places } = await fixture();
  try {
    const file = join(rootDir, 'japan-2027.html');
    const table = '<details id="food-map-points"><table><tbody>stale</tbody></table></details>';
    await writeFile(file, (await readFile(file, 'utf8')) + table);
    Object.assign(places.places[0], {
      name:'Yama & Soba', name_ja:'山そば', city:'Hakone', location_query:'山そば, 湯本',
      google_maps_url:'https://example.org/?q=A&x=1', notes:'До 17:00, зал "B"', budget_jpy_text:'¥1,100 за порцию',
      area:'Хаконэ-Юмото', specialty:'Соба, овощи & соус', menu_ja:'山菜そば'
    });
    await writeFile(join(rootDir, 'maps/japan-food-places.json'), JSON.stringify(places));
    await build({rootDir});
    const source = await readFile(file,'utf8');
    assert.ok(source.includes('Yama &amp; Soba</a>'));
    assert.ok(source.includes('До 17:00, зал &quot;B&quot;'));
    const tableBody = source.match(/<tbody>([\s\S]+?)<\/tbody>/)[1];
    assert.match(tableBody, /Хаконэ-Юмото.*Соба, овощи &amp; соус.*山菜そば/);
    assert.ok(!source.includes('stale'));
    const csv = await readFile(join(rootDir, 'dist/maps/japan-food-places.csv'), 'utf8');
    assert.match(csv,/^\uFEFFНазвание,Место,Город,/);
    assert.ok(csv.includes('Хаконэ-Юмото,"Соба, овощи & соус",山菜そば'));
    assert.ok(csv.includes('Yama & Soba / 山そば,"山そば, 湯本",Хаконэ,,,"¥1,100 за порцию",,"До 17:00, зал ""B"""'));
    await build({rootDir});
    assert.equal(await readFile(file, 'utf8'), source);
    assert.equal(await readFile(join(rootDir, 'maps/japan-food-places.csv'), 'utf8'), csv);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('production compacts the embedded JSON without altering strings or the editable plan', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir } = await fixture();
  try {
    const data = { dishes: [{ name: 'One  two\nthree </script>' }] };
    await writeFile(join(rootDir, 'maps/japan-food-guide.json'), JSON.stringify(data));
    await build({ rootDir });
    const embedded = html => html.match(/<script id="food-guide-data"[^>]*>([\s\S]*?)<\/script>/)[1];
    const source = embedded(await readFile(join(rootDir, 'japan-2027.html'), 'utf8'));
    const deployed = embedded(await readFile(join(rootDir, 'dist/japan-2027.html'), 'utf8'));
    assert.ok(deployed.length < source.length);
    assert.deepEqual(JSON.parse(deployed), data);
    assert.deepEqual(JSON.parse(source), data);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('production package precaches every runtime asset and keeps source development-only', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir } = await fixture();
  try {
    const { version } = await build({ rootDir });
    assert.match(version, /^[a-f0-9]{16}$/);
    const worker = await readFile(join(rootDir, 'dist/sw.js'), 'utf8');
    const core = JSON.parse(worker.match(/const CORE_ASSETS = (\[[\s\S]*?\]);/)[1]);
    const integrities = JSON.parse(worker.match(/const CORE_INTEGRITY = (\{[\s\S]*?\});/)[1]);
    for (const file of ['index.html', 'japan-2027.html', 'assets/app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'maps/japan-food-places.json', 'maps/japan-daily-walks.json', 'maps/japan-day-schedule.json', 'maps/japan-food-places.csv']) {
      assert.ok(core.includes(file), 'Precache must include ' + file);
      const bytes = await readFile(join(rootDir, 'dist', file));
      assert.equal(integrities[file], 'sha256-' + createHash('sha256').update(bytes).digest('base64'));
    }
    const output = await readFile(join(rootDir, 'dist/japan-2027.html'), 'utf8');
    assert.ok(output.includes('content="' + version + '"'));
    assert.ok((await readFile(join(rootDir, 'japan-2027.html'), 'utf8')).includes('content="development"'));
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('offline version stays stable for unchanged files and changes with runtime or worker content', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir } = await fixture();
  try {
    const first = await build({ rootDir });
    assert.match(first.version, /^[a-f0-9]{16}$/);
    assert.equal((await build({ rootDir })).version, first.version);
    await writeFile(join(rootDir, 'assets/app.js'), 'window.applicationReady = "new";');
    const second = await build({ rootDir });
    assert.notEqual(second.version, first.version);
    const worker = await readFile(join(rootDir, 'pwa/worker.js'), 'utf8');
    await writeFile(join(rootDir, 'pwa/worker.js'), worker + '\n// new lifecycle');
    assert.notEqual((await build({ rootDir })).version, second.version);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('canonical day durations exclude optional visits and stay stable across builds', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir } = await fixture();
  try {
    const file = join(rootDir, 'japan-2027.html');
    const route = '<section id="route"><table><thead><tr><th>День</th><th>План</th></tr></thead><tbody><tr><td>10 мая</td><td>Токио</td></tr></tbody></table></section>';
    await writeFile(file, (await readFile(file, 'utf8')).replace('<h1>Plan</h1>', route));
    await writeFile(join(rootDir, 'maps/japan-day-schedule.json'), JSON.stringify({
      days: [{ date: '2027-05-10', variants: [{ label: 'Токио <вариант>', free_time: 'После обеда свободно', blocks: [
        { kind: 'walking', minutes: [60, 90] }, { kind: 'visit', minutes: [120, 180], optional: true }
      ] }] }], segments: {}
    }));
    const first = await build({ rootDir });
    const source = await readFile(file, 'utf8');
    assert.equal((source.match(/<th data-timing-column>/g) || []).length, 1);
    assert.equal((source.match(/<td data-timing-date=/g) || []).length, 1);
    assert.ok(source.includes('Токио &lt;вариант&gt;: ≈ 1 ч – 1 ч 30 мин'));
    assert.equal((await build({ rootDir })).version, first.version);
    assert.equal(await readFile(file, 'utf8'), source);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('missing manifest icons block an incomplete offline publication', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir } = await fixture();
  try {
    await writeFile(join(rootDir, 'manifest.webmanifest'), JSON.stringify({ icons: [{ src: 'icons/missing.png' }] }));
    await assert.rejects(build({ rootDir }), /Missing PWA asset.*missing/);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('inconsistent source count blocks a misleading publication', async () => {
  const { build } = await import('../scripts/build.mjs');
  const rootDir = await mkdtemp(join(tmpdir(), 'japan-build-invalid-'));
  try {
    await mkdir(join(rootDir, 'maps'));
    await writeFile(join(rootDir, 'japan-2027.html'), '<script id="places-data" type="application/json">{}</script>');
    await writeFile(join(rootDir, 'maps/japan-food-places.json'), JSON.stringify({ count: 43, places: [] }));
    await assert.rejects(build({ rootDir }), /count differs/);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});

test('offline map downloads stay compact and have the same records as the editable files', async () => {
  const { build } = await import('../scripts/build.mjs');
  const { rootDir } = await fixture();
  try {
    const file = 'maps/japan-day-schedule.json';
    const source = JSON.stringify({days: [], segments: {}, note: 'One  two\nthree'}, null, 2);
    await writeFile(join(rootDir, file), source);
    await build({ rootDir });
    const output = await readFile(join(rootDir, 'dist', file), 'utf8');
    assert.ok(output.length < source.length);
    assert.deepEqual(JSON.parse(output), JSON.parse(source));
    assert.equal(await readFile(join(rootDir, file), 'utf8'), source);
  } finally { await rm(rootDir, { recursive: true, force: true }); }
});
