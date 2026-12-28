import { join } from 'node:path';
import { bakeAll, findAssetFiles } from './kit/bake.ts';

const outDir = join(import.meta.dirname, '../../assets/baked');
const start = performance.now();
const { baked, cached, removed } = await bakeAll(findAssetFiles(import.meta.dirname), outDir);
for (const id of baked) console.log(`구움   ${id}`);
for (const id of removed) console.log(`지움   ${id}`);
console.log(
  `새로 ${baked.length}, 그대로 ${cached.length}, 삭제 ${removed.length} (${(performance.now() - start).toFixed(0)}ms)`,
);
