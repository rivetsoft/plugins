// The Rivet apps' plugin list (apps/registry.json): its rules, shared by the check and its tests.
//
// A listing's shape follows rivetsoft/apps crates/rivet-ext/src/store.rs, and a plugin.conf is read
// with the rules of crates/rivet-ext/src/manifest.rs. Change them together. What the apps would
// quietly leave out (a dropped line) fails here instead.
import { isObject, licenseOk, validId, versionOk, compareVersions } from "./shell.mjs";
import { APP_PERMISSIONS, MARKET_KEYS, MARKET_RELEASE_KEYS, SHELL_PERMISSIONS, checkMarketListing, checkMarketRelease } from "./market.mjs";

export const LISTING_KEYS = ["id", "name", "description", "author", "homepage", "license", "apps", "releases", "requires", ...MARKET_KEYS];
const REQUIRED_KEYS = ["id", "name", "description", "author", "homepage", "license"];
export const RELEASE_KEYS = ["version", "download", "sha256", "min_versions", "below_versions", ...MARKET_RELEASE_KEYS];
export const OFFICIAL_HOME = "https://github.com/rivetsoft/plugins/tree/main/apps/plugins/";
export const isOfficial = (row) => typeof row?.homepage === "string" && row.homepage.trim() === OFFICIAL_HOME + row.id;

/** The apps that take plugins, by the id a plugin.conf names them with. */
export const APPS = ["notes", "edit", "files", "softcore"];
/** The plugins that come with an app: a listing with one of these ids would replace it. */
export const INCLUDED = ["readability", "formatters", "checksums"];
/** The plugin API the apps speak (rivet_ext::API). */
export const API = 2;
export const PERMISSIONS = APP_PERMISSIONS;
const KINDS = ["command", "panel", "template", "formatter", "action", "status", "cursor"];
/** What an API 2 plugin can listen for (`listen=`). */
export const EVENTS = ["open", "save", "change", "focus", "folder", "close"];
const PLAIN = ["name", "description", "author", "version", "license", "api", "program", "exec", "permissions", "requires", "listen"];

const text = (row, key) => (typeof row?.[key] === "string" ? row[key].trim() : "");
const list = (v) => v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const inside = (rel) => rel.trim() !== "" && !rel.trim().startsWith("/") && !rel.split("/").includes("..");

/**
 * A plugin.conf as the apps read it: its plain keys, what it adds (`apps`: the ids it adds to)
 * and the lines the apps would leave out, each "key: why". Shell-only keys (Rivet Shell's
 * `exec=`, `menu=`, `launcher=` and the like) are the shell's, and not dropped.
 */
export function appsConf(body) {
  const conf = {};
  const later = [];
  for (const line of body.split("\n")) {
    const t = line.trim();
    if (t.startsWith("#")) continue;
    const at = t.indexOf("=");
    if (at < 0) continue;
    const k = t.slice(0, at).trim();
    const v = t.slice(at + 1).trim();
    if (PLAIN.includes(k)) conf[k] = v;
    else later.push([k, v]);
  }
  const dropped = [];
  const permissions = list(conf.permissions ?? "");
  for (const p of permissions) if (!PERMISSIONS.includes(p) && !SHELL_PERMISSIONS.includes(p)) dropped.push(`permissions: ${p} isn't a permission`);
  const program = (conf.program ?? "").trim() !== "";
  const apiNow = conf.api === undefined ? 1 : /^\d+$/.test(conf.api) ? Number(conf.api) : Infinity;
  const listen = list(conf.listen ?? "");
  for (const e of listen) if (!EVENTS.includes(e)) dropped.push(`listen: ${e} isn't an event (${EVENTS.join(", ")})`);
  if (listen.length && (apiNow < 2 || !program)) dropped.push("listen: it needs api=2 and a program= to send events to");
  const keysOk = (k) => {
    const parts = k.split("+").map((p) => p.trim());
    const key = parts.pop();
    return parts.length > 0 && /^[A-Za-z0-9]+$/.test(key ?? "") && parts.every((m) => ["ctrl", "alt", "shift"].includes(m.toLowerCase()));
  };
  const can = (p) => permissions.includes(p);
  const apps = new Set();
  let adds = 0;
  for (const [k, v] of later) {
    const dot = k.indexOf(".");
    if (dot < 0) continue;
    const kind = k.slice(0, dot);
    const id = k.slice(dot + 1);
    if (kind === "setting" || !KINDS.includes(kind)) continue;
    const drop = (why) => dropped.push(`${k}: ${why}`);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) {
      drop("its id may hold only letters, digits, - and _");
      continue;
    }
    const parts = v.split("|");
    const first = parts[0].trim();
    const a = (parts[1] ?? "").trim();
    const b = parts.slice(2).join("|").trim();
    const named = list(first);
    if (named.length === 0) {
      drop("it names no app");
      continue;
    }
    let ok = false;
    const answered = kind === "command" || kind === "panel" || kind === "status";
    if (answered && !program) drop("there's no program= to answer it");
    else if (answered && a === "") drop("it has no title");
    else if (kind === "status" && apiNow < 2) drop("a status item needs api=2");
    else if (kind === "command" && b !== "" && apiNow < 2) drop("keys for a command need api=2");
    else if (kind === "command" && b !== "" && !keysOk(b)) drop("its keys aren't ones like Ctrl+Alt+D");
    else if (answered) ok = true;
    else if (kind === "template") (a !== "" && inside(b) ? (ok = true) : drop("it needs a name and a file inside the plugin's folder"));
    else if (kind === "cursor") (a !== "" && inside(b) ? (ok = true) : drop("it needs a name and a folder inside the plugin's folder"));
    else if (kind === "formatter") {
      if (list(a).length === 0) drop("it names no language");
      else if (b.split(/\s+/).filter(Boolean).length === 0 && !program) drop("it has no filter and there's no program= to answer it");
      else if (!(can("read") && can("write"))) drop("a formatter needs permissions=read,write");
      else ok = true;
    } else if (!program) drop("there's no program= to answer it");
    else if (a === "" || list(b).length === 0) drop("it needs a title and file types");
    else ok = true;
    if (ok) {
      adds++;
      for (const app of named) apps.add(app);
    }
  }
  const api = conf.api === undefined ? 1 : /^\d+$/.test(conf.api) ? Number(conf.api) : Infinity;
  return { conf, apps: [...apps].sort(), adds, dropped, api };
}

/** The problems with a plugin.conf the list is to offer for `listedApps`, each a sentence. */
export function confProblems(body, listedApps) {
  const { apps, adds, dropped, api } = appsConf(body);
  const out = dropped.map((d) => `its plugin.conf has a line the apps leave out (${d})`);
  if (adds === 0) out.push("its plugin.conf adds nothing to the apps");
  if (api > API) out.push(`its plugin.conf asks for api=${api}; the apps speak ${API}`);
  for (const app of apps) if (!APPS.includes(app)) out.push(`its plugin.conf adds to "${app}", which isn't an app that takes plugins (${APPS.join(", ")})`);
  const listed = [...listedApps].sort();
  if (JSON.stringify(listed) !== JSON.stringify(apps.filter((a) => APPS.includes(a)))) out.push(`apps is [${listed.join(", ")}], but its plugin.conf adds to [${apps.join(", ")}]`);
  return out;
}

/** Check the list's shape, without the network. `local` allows file:// downloads. */
export function checkAppsList(list, { local = false } = {}) {
  const problems = [];
  const fail = (where, what) => problems.push(`${where}: ${what}`);
  const addressOk = (url) => url.startsWith("https://") || (local && url.startsWith("file://"));
  if (!isObject(list) || !Array.isArray(list.plugins) || Object.keys(list).some((k) => k !== "plugins")) {
    return [`the list must be one object with a "plugins" array, and nothing else`];
  }
  const seen = new Set();
  list.plugins.forEach((row, index) => {
    const where = `plugins[${index}]${typeof row?.id === "string" ? ` (${row.id})` : ""}`;
    if (!isObject(row)) return fail(where, "a listing is an object");
    for (const key of Object.keys(row)) if (!LISTING_KEYS.includes(key)) fail(where, `unknown field "${key}"; a listing has ${LISTING_KEYS.join(", ")}`);
    for (const key of REQUIRED_KEYS) if (typeof row[key] !== "string" || row[key].trim() === "") fail(where, `${key} is required`);
    if ("requires" in row) {
      const req = row.requires;
      if (!isObject(req) || Object.keys(req).some((k) => !["program", "name"].includes(k)) || !/^[A-Za-z0-9._+-]{1,64}$/.test(text(req, "program")) || text(req, "name") === "") {
        fail(where, `requires is the program it needs: {"program": "python3", "name": "Python 3"}, the program's name (no path) and its name for people`);
      }
    }
    const id = text(row, "id");
    if (id && !validId(id)) fail(where, "id is the folder it's installed as: small letters, digits, - and _, starting with a letter or digit, at most 40");
    if (id && INCLUDED.includes(id)) fail(where, `id is taken by a plugin that comes with an app (${INCLUDED.join(", ")})`);
    if (id && seen.has(id)) fail(where, "id is listed twice");
    seen.add(id);
    if (!Array.isArray(row.apps) || row.apps.length === 0 || !row.apps.every((a) => typeof a === "string" && APPS.includes(a)) || new Set(row.apps).size !== row.apps.length) {
      fail(where, `apps is the apps it adds to, each once: some of ${APPS.join(", ")}`);
    }
    const homepage = text(row, "homepage");
    if (homepage && !homepage.startsWith("https://")) fail(where, "homepage must be an https address");
    const license = text(row, "license");
    if (license && !licenseOk(license)) fail(where, "license must be an OSI-approved SPDX id, or several joined with OR or AND");
    checkMarketListing(row, (what) => fail(where, what), { local });
    if (!Array.isArray(row.releases) || row.releases.length === 0) return fail(where, "releases is required: at least one, newest first");
    const versions = new Set();
    let before = null;
    row.releases.forEach((rel, ri) => {
      const at = `${where} releases[${ri}]`;
      if (!isObject(rel)) return fail(at, "a release is an object");
      for (const key of Object.keys(rel)) if (!RELEASE_KEYS.includes(key)) fail(at, `unknown field "${key}"; a release has ${RELEASE_KEYS.join(", ")}`);
      const version = text(rel, "version");
      if (version === "" || version.length > 40) fail(at, "version must be set, at most 40 characters: the same text as version= in its plugin.conf");
      else if (versions.has(version)) fail(at, `version ${version} is listed twice`);
      versions.add(version);
      if (!addressOk(text(rel, "download")) || !text(rel, "download").endsWith(".tar.gz")) fail(at, "download must be an https address of a .tar.gz");
      if (!/^[0-9a-f]{64}$/.test(text(rel, "sha256").toLowerCase())) fail(at, "sha256 must be the archive's SHA-256, 64 hex digits");
      if ("min_versions" in rel) {
        const m = rel.min_versions;
        const good = isObject(m) && Object.entries(m).every(([app, v]) => Array.isArray(row.apps) && row.apps.includes(app) && typeof v === "string" && versionOk(v.trim()));
        if (!good) fail(at, `min_versions is the oldest version of each app it runs on, for apps it adds to: {"notes": "0.8.0"}`);
      }
      checkMarketRelease(rel, (what) => fail(at, what), { belowKey: "below_versions", apps: Array.isArray(row.apps) ? row.apps : [] });
      if (before !== null && versionOk(before) && versionOk(version) && compareVersions(version, before) >= 0) fail(at, `releases are newest first: ${version} comes after ${before}`);
      before = version;
    });
  });
  return problems;
}
