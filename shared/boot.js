
// 按 <body data-character="..."> 组装共享 bundle，再加载唯一一份 app.js
import { initNav } from './nav.js';
const id = document.body.dataset.character || 'canhong';
const entry = await (await fetch('../json/characters/index.json')).json();
const meta = entry.find((e) => e.id === id);
if (!meta) throw new Error('未登记的角色: ' + id);
const [charData, ...commonData] = await Promise.all([
  fetch('../' + meta.data).then((r) => r.json()),
  ...meta.common.map((u) => fetch('../' + u).then((r) => r.json())),
]);
const common = Object.fromEntries(meta.common.map((u, i) => [u.split('/').pop().replace('.json', ''), commonData[i]]));
window.__DSH_EMBEDDED_BUNDLE__ = {
  characters: charData.characters, arcs: charData.arcs, skills: charData.skills,
  ...common,
};
initNav();
await import('./app.js');
