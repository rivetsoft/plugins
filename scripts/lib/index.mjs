// The marketplace index (index.json): every listing of every list in one file, each naming the
// apps it's for, made from apps/registry.json and shell/registry.json and their revoked.json.
// Nobody edits it by hand: a listing is added to its own list, and `node scripts/build-index.mjs`
// writes the index again. The apps' Get Plugins, Rivet Manager, rivetctl and the website read it.
//
// Its shape is the apps' list's (rivetsoft/apps crates/rivet-ext/src/store.rs reads both), with
// each listing's `list`, its `apps` (`shell` for one from Rivet Shell's list), whether it's
// `official`, and the revocations of both lists beside the listings. Change them together.
import { isOfficial as officialApp } from "./apps.mjs";
import { isOfficial as officialShell } from "./shell.mjs";
import { MARKET_KEYS } from "./market.mjs";

/** The index's own version: it goes up when a field changes what it means, never for a new one. */
export const INDEX_FORMAT = 1;
/** The lists the index is made from, by name, with the file each is. */
export const LISTS = { apps: "apps/registry.json", shell: "shell/registry.json" };
/** The app a listing from Rivet Shell's list is for. */
export const SHELL = "shell";

const clean = (v) => (typeof v === "string" ? v.trim() : v);
const perApp = (one, each) => {
  const out = {};
  if (typeof one === "string" && one.trim() !== "") out[SHELL] = one.trim();
  for (const [app, v] of Object.entries(each ?? {})) out[app] = v.trim();
  return out;
};

/** One listing as the index has it. `list` is the list it's from: `apps` or `shell`. */
export function indexEntry(list, row) {
  const shell = list === "shell";
  const out = {
    id: row.id.trim(),
    list,
    apps: shell ? [SHELL] : [...row.apps],
    name: row.name.trim(),
    description: row.description.trim(),
    author: row.author.trim(),
    homepage: row.homepage.trim(),
    license: row.license.trim(),
    official: shell ? officialShell(row) : officialApp(row),
  };
  if (row.requires) out.requires = { program: row.requires.program.trim(), name: row.requires.name.trim() };
  for (const key of MARKET_KEYS) if (key in row) out[key] = clean(row[key]);
  out.releases = row.releases.map((rel) => {
    const r = { version: rel.version.trim(), download: rel.download.trim(), sha256: rel.sha256.trim().toLowerCase(), api: rel.api ?? 1 };
    const min = perApp(rel.min_version, rel.min_versions);
    const below = perApp(rel.below_version, rel.below_versions);
    if (Object.keys(min).length) r.min_versions = min;
    if (Object.keys(below).length) r.below_versions = below;
    if (rel.signature) r.signature = rel.signature.trim();
    return r;
  });
  return out;
}

/**
 * The index from the lists and their revocations, each already checked:
 * `{ apps: { list, revoked }, shell: { list, revoked } }`, a list as its registry.json and
 * revoked as its revoked.json's rows. Listings are in order of name, then list.
 */
export function buildIndex(lists) {
  const plugins = [];
  const revoked = [];
  for (const name of Object.keys(LISTS)) {
    const { list, revoked: rows = [] } = lists[name] ?? { list: { plugins: [] } };
    for (const row of list.plugins) plugins.push(indexEntry(name, row));
    for (const row of rows) revoked.push({ list: name, id: row.id.trim(), versions: (row.versions ?? []).map((v) => v.trim()), reason: row.reason.trim() });
  }
  const key = (p) => [p.name.toLowerCase(), p.id, p.list];
  plugins.sort((a, b) => {
    const [ka, kb] = [key(a), key(b)];
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    return 0;
  });
  return { format: INDEX_FORMAT, lists: { ...LISTS }, plugins, revoked };
}

/**
 * What's wrong between the lists, each a sentence: a plugin in both lists is one plugin, so its
 * two listings must agree on who made it and its license.
 */
export function indexProblems(index) {
  const out = [];
  const byId = new Map();
  for (const p of index.plugins) {
    const other = byId.get(p.id);
    if (!other) {
      byId.set(p.id, p);
      continue;
    }
    for (const field of ["author", "license"]) if (other[field] !== p[field]) out.push(`${p.id} is in both lists with a different ${field} ("${other[field]}" in ${other.list}/, "${p[field]}" in ${p.list}/): an id is one plugin everywhere`);
  }
  return out;
}
