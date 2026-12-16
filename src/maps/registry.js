// Map registry for the game. The list lives in config.json ("maps"); to add a map:
//   1. put its map file in maps/<id>.json and a picture in maps/<id>.jpg (16:9, ~480x270)
//   2. add { "id", "name", "file", "picture" } to "maps" in config.json
// Only the Ring is part of the page. Map files and the shared builder code are downloaded the
// first time a map is chosen (or prefetched while the map list is open), then cached.
const DEFAULT = [
  { id: 'random', name: 'Random map', random: true },
  { id: 'ring', name: 'The Ring', builtin: true, picture: 'maps/ring.jpg' },
  { id: 'courtyard', name: 'The Courtyard', file: 'maps/courtyard.json', picture: 'maps/courtyard.jpg' },
];
export const mapList = (CFG) => (CFG && Array.isArray(CFG.maps) && CFG.maps.length ? CFG.maps : DEFAULT);

const defs = new Map();
let builder = null;
const getBuilder = () => (builder ??= import('./builder.js'));
function getDef(entry) {
  if (!defs.has(entry.id)) defs.set(entry.id, fetch(entry.file).then(r => { if (!r.ok) throw new Error(entry.file + ' ' + r.status); return r.json(); }).catch(e => { defs.delete(entry.id); throw e; }));
  return defs.get(entry.id);
}
// download only (no building): cheap, safe to call while menus are open
export function prefetchMap(entry) {
  if (!entry || entry.builtin || entry.random || !entry.file) return;
  getDef(entry).catch(() => {}); getBuilder().catch(() => {});
}
export async function loadBuiltMap(entry, renderer, quality) {
  const [def, mod] = await Promise.all([getDef(entry), getBuilder()]);
  return mod.buildMap(def, { renderer, quality });
}
