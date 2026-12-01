import { readFile, writeFile, mkdir, readdir, access, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function build({ rootDir = projectRoot, outputDir = resolve(rootDir, 'dist') } = {}) {
  const canonicalPath = resolve(rootDir, 'japan-2027.html');
  let html = await readFile(canonicalPath, 'utf8');
  for (const [id, file] of [['places', 'japan-food-places.json'], ['walks', 'japan-daily-walks.json']]) {
    const data = JSON.parse(await readFile(resolve(rootDir, 'maps', file), 'utf8'));
    if (id === 'places' && data.count !== data.places.length) throw new Error('Food map count differs from actual places');
    const expression = new RegExp('(<script id="' + id + '-data" type="application/json">)[\\s\\S]*?(</script>)');
    if (!expression.test(html)) throw new Error('Missing embedded dataset: ' + id);
    const serialized = JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
    html = html.replace(expression, (_match, start, end) => start + '\n' + serialized + '\n' + end);
  }
  if (html !== await readFile(canonicalPath, 'utf8')) await writeFile(canonicalPath, html);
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
    const data = await readFile(resolve(rootDir, file));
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
