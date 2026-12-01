import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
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
  await rm(outputDir, { recursive: true, force: true });
  await mkdir(outputDir, { recursive: true });
  for (const entry of ['assets', 'maps', 'index.html', 'japan-2027.html']) await cp(resolve(rootDir, entry), resolve(outputDir, entry), { recursive: true });
  return { outputDir, entry: resolve(outputDir, 'index.html') };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await build();
  console.log('Static application built: ' + result.outputDir);
}
