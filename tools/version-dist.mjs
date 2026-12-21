import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('extension/package.json', root), 'utf8'));

if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error('Invalid extension version');
}

mkdirSync(new URL('dist/', root), { recursive: true });

for (const [source, target] of [
  ['dist/vectorlogic.vsix', `dist/vectorlogic-${version}.vsix`],
  ['examples/stress/vectorlogic-stress.md', `dist/vectorlogic-stress-${version}.md`],
]) {
  copyFileSync(new URL(source, root), new URL(target, root));
  console.log(target);
}
