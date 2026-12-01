const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, writeFile, readFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

test('build synchronizes map data, escapes HTML boundaries and ships every required asset', async () => {
  const { build } = await import('../scripts/build.mjs');
  const rootDir = await mkdtemp(join(tmpdir(), 'japan-build-'));
  try {
    await mkdir(join(rootDir, 'maps'));
    await mkdir(join(rootDir, 'assets'));
    const places = { count: 1, places: [{ name: '</script><img src=x onerror=alert(1)>', id: 'one' }] };
    await writeFile(join(rootDir, 'maps/japan-food-places.json'), JSON.stringify(places));
    await writeFile(join(rootDir, 'maps/japan-daily-walks.json'), JSON.stringify({ segments: [] }));
    await writeFile(join(rootDir, 'assets/app.js'), 'window.applicationReady = true;');
    await writeFile(join(rootDir, 'index.html'), '<a href="japan-2027.html">Open</a>');
    await writeFile(join(rootDir, 'japan-2027.html'), '<h1>Plan</h1><script id="places-data" type="application/json">{}</script><script id="walks-data" type="application/json">{}</script>');
    const result = await build({ rootDir });
    const html = await readFile(join(rootDir, 'dist/japan-2027.html'), 'utf8');
    const embedded = html.match(/<script id="places-data"[^>]*>([\s\S]*?)<\/script>/)[1];
    assert.deepEqual(JSON.parse(embedded), places);
    assert.equal(html.includes('<img src=x'), false);
    assert.equal(await readFile(join(rootDir, 'dist/assets/app.js'), 'utf8'), 'window.applicationReady = true;');
    assert.equal(result.entry, join(rootDir, 'dist/index.html'));
    assert.equal(await readFile(join(rootDir, 'japan-2027.html'), 'utf8'), html);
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
