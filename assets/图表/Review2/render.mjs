import { Graphviz } from '@hpcc-js/wasm';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = fileURLToPath(new URL('.', import.meta.url));
const graphviz = await Graphviz.load();
for (const name of ['architecture', 'concurrency', 'er', 'publish', 'ui']) {
  const source = await readFile(join(directory, `${name}.dot`), 'utf8');
  const svg = graphviz.layout(source, 'svg', 'dot');
  await writeFile(join(directory, `${name}.svg`), svg, 'utf8');
  console.log(`${name}: ${svg.length} bytes`);
}
