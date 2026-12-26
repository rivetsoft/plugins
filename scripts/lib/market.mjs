// What a list or a marketplace shows before a plugin is installed: the fields a listing may have
// beyond its id, name, description, author, homepage and license, and the plugin.conf keys they
// come from. Both lists take them, every one optional.
//
// The rules follow rivetsoft/apps crates/rivet-ext/src/manifest.rs (the plugin.conf keys) and
// crates/rivet-ext/src/store.rs (the listing's fields); docs/extensions.md there, The manifest and
// Packages, says what each is. Change them together.
//
// It imports nothing, so shell.mjs and apps.mjs can both build on it.

/** A listing's fields for a marketplace: every one optional but `cover`, which every listing has. */
export const MARKET_KEYS = ["cover", "publisher", "repository", "icon", "screenshots", "categories", "tags", "permissions"];
/** A release's optional fields for a marketplace (besides each list's upper bound on the app's version). */
export const MARKET_RELEASE_KEYS = ["api", "signature"];
export const CATEGORIES = ["writing", "code", "files", "appearance", "productivity", "integrations", "utilities"];
/** What an apps plugin may see and change (rivet_ext::Permission). */
export const APP_PERMISSIONS = ["read", "write", "network"];
/** What a Rivet Shell plugin may ask the shell for (Shell plugin API 2: apps/rivet-shell/PLUGINS.md in rivetsoft/apps). */
export const SHELL_PERMISSIONS = ["apps", "launch", "pins", "recent", "user", "power", "keys"];
/** Every permission a plugin.conf's `permissions=` and a listing's `permissions` may name: the apps skip the shell's and the shell the apps'. */
export const PERMISSIONS = [...APP_PERMISSIONS, ...SHELL_PERMISSIONS];
const MAX_TAGS = 8;

const validId = (id) => /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id);
const compareVersions = (a, b) => {
  const [pa, pb] = [a.split(/[-+]/)[0].split(".").map(Number), b.split(/[-+]/)[0].split(".").map(Number)];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return Math.sign((pa[i] ?? 0) - (pb[i] ?? 0));
  return 0;
};
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const https = (v) => typeof v === "string" && /^https:\/\/\S+$/.test(v.trim());
const words = (v) => v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const tagOk = (t) => t.length <= 24 && /^[\p{L}\p{N}-]+$/u.test(t);
const inside = (rel) => rel.trim() !== "" && !rel.trim().startsWith("/") && !rel.split("/").includes("..");

/** A plugin's version: semver, `MAJOR.MINOR.PATCH` with `-prerelease` and `+build`; one or two numbers are read with the rest as 0. */
export function semverOk(v) {
  const m = /^(\d+(?:\.\d+){0,2})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(v);
  return v.length <= 40 && m !== null && m[1].split(".").every((p) => p.length <= 9 && (p === "0" || !p.startsWith("0")));
}

/** An app's version in a list: digits and dots. */
const appVersionOk = (v) => /^\d{1,6}(\.\d{1,6}){0,3}$/.test(v);

/** `>=0.8.0`, `<2.0.0`, both joined with a comma, a bare version (the oldest) or `*`: `{ min, below }`, or null. */
export function parseRange(v) {
  const out = { min: "", below: "" };
  for (const part of v.split(",").map((p) => p.trim())) {
    if (part === "*") continue;
    const [slot, ver] = part.startsWith(">=") ? ["min", part.slice(2).trim()] : part.startsWith("<") ? ["below", part.slice(1).trim()] : ["min", part];
    if (out[slot] !== "" || !semverOk(ver)) return null;
    out[slot] = ver;
  }
  if (out.min && out.below && compareVersions(out.below, out.min) <= 0) return null;
  return out;
}

/**
 * The marketplace keys of a plugin.conf, as `rivet_ext::manifest` reads them, and the lines it
 * would leave out, each "key: why". `id` is the id it's listed as.
 */
export function marketConf(body, id) {
  const got = { id: "", publisher: "", repository: "", homepage: "", icon: "", screenshots: [], categories: [], tags: [], permissions: [], api: 1, ranges: {} };
  const dropped = [];
  for (const line of body.split("\n")) {
    const t = line.trim();
    if (t.startsWith("#")) continue;
    const at = t.indexOf("=");
    if (at < 0) continue;
    const k = t.slice(0, at).trim();
    const v = t.slice(at + 1).trim();
    if (k === "id") {
      got.id = v;
      if (v !== id) dropped.push(`id: it says ${v}, but it's listed as ${id}`);
    } else if (k === "version") {
      if (!semverOk(v)) dropped.push(`version: ${v} isn't a version like 1.2.0`);
    } else if (k === "publisher") {
      if (validId(v)) got.publisher = v;
      else dropped.push("publisher: small letters, digits, - and _, as an id");
    } else if (k === "homepage" || k === "repository") {
      if (https(v)) got[k] = v;
      else dropped.push(`${k}: it isn't an https address`);
    } else if (k === "icon") {
      if (inside(v) && /\.(svg|png)$/.test(v)) got.icon = v;
      else dropped.push("icon: it needs an .svg or .png inside the plugin's folder");
    } else if (k === "categories") {
      for (const c of words(v)) {
        if (!CATEGORIES.includes(c)) dropped.push(`categories: ${c} isn't one (${CATEGORIES.join(", ")})`);
        else if (!got.categories.includes(c)) got.categories.push(c);
      }
    } else if (k === "tags") {
      for (const tag of words(v)) {
        if (!tagOk(tag)) dropped.push(`tags: ${tag} isn't one word of at most 24 letters`);
        else if (!got.tags.includes(tag) && got.tags.length < MAX_TAGS) got.tags.push(tag);
      }
    } else if (k === "permissions") {
      for (const p of words(v)) if (PERMISSIONS.includes(p) && !got.permissions.includes(p)) got.permissions.push(p);
    } else if (k === "api") {
      got.api = /^\d+$/.test(v) ? Number(v) : Infinity;
    } else if (k.startsWith("app.")) {
      const app = k.slice(4);
      const range = validId(app) ? parseRange(v) : null;
      if (!range) dropped.push(`${k}: it isn't a range like >=0.8.0, <2.0.0`);
      else if (app in got.ranges) dropped.push(`${k}: the app is named twice`);
      else got.ranges[app] = range;
    } else if (k.startsWith("screenshot.")) {
      const sid = k.slice(11);
      const [file, ...caption] = v.split("|");
      if (/^[A-Za-z0-9_-]+$/.test(sid) && inside(file) && /\.(png|jpe?g)$/i.test(file.trim())) got.screenshots.push({ id: sid, file: file.trim(), caption: caption.join("|").trim() });
      else dropped.push(`${k}: it needs a .png or .jpg inside the plugin's folder`);
    }
  }
  return { ...got, dropped };
}

/**
 * A plugin's cover, the picture the marketplace, Get Plugins and Rivet Manager show for it: a PNG
 * or a WebP of exactly this size, no bigger than this. Nothing else about it is checked.
 */
export const COVER = { width: 1280, height: 720, maxBytes: 1024 * 1024 };

/** A cover's address: https (or file:// in a local list), ending in .png or .webp. */
export const coverUrlOk = (v, local = false) => typeof v === "string" && (https(v) || (local && /^file:\/\/\S+$/.test(v.trim()))) && /\.(png|webp)$/i.test(v.trim());

/** A PNG's or a WebP's type and size, from its header; null for anything else. */
export function imageInfo(b) {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a && b.toString("latin1", 12, 16) === "IHDR") {
    return { type: "png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b.length >= 30 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const chunk = b.toString("latin1", 12, 16);
    if (chunk === "VP8X") return { type: "webp", width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (chunk === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { type: "webp", width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L" && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return { type: "webp", width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
    }
  }
  return null;
}

/** What's wrong with a cover's bytes, for the listing's address `url`: [] when it's fine. */
export function coverProblems(bytes, url) {
  if (bytes.length > COVER.maxBytes) return [`the cover is ${bytes.length} bytes; the limit is ${COVER.maxBytes} (1 MiB)`];
  const info = imageInfo(bytes);
  if (!info) return ["the cover isn't a PNG or a WebP"];
  const out = [];
  const ext = url.trim().toLowerCase().endsWith(".webp") ? "webp" : "png";
  const named = { png: "PNG", webp: "WebP" };
  if (info.type !== ext) out.push(`the cover is a ${named[info.type]}, but its address ends in .${ext}`);
  if (info.width !== COVER.width || info.height !== COVER.height) out.push(`the cover is ${info.width}×${info.height}; it must be ${COVER.width}×${COVER.height}`);
  return out;
}

/** Check a listing's marketplace fields, without the network. */
export function checkMarketListing(row, fail, { local = false } = {}) {
  if (!("cover" in row)) fail(`cover is required: the https address of a ${COVER.width}×${COVER.height} PNG or WebP, at most 1 MiB`);
  else if (!coverUrlOk(row.cover, local)) fail("cover is the https address of a .png or a .webp");
  if ("publisher" in row && !(typeof row.publisher === "string" && validId(row.publisher.trim()))) fail("publisher is who publishes it, as an id: small letters, digits, - and _");
  for (const key of ["repository", "icon"]) if (key in row && !https(row[key])) fail(`${key} must be an https address`);
  if ("icon" in row && https(row.icon) && !/\.(svg|png)$/.test(row.icon.trim())) fail("icon is an .svg or a .png");
  if ("screenshots" in row) {
    const ok = Array.isArray(row.screenshots) && row.screenshots.every((s) => isObject(s) && Object.keys(s).every((k) => k === "url" || k === "caption") && https(s.url) && /\.(png|jpe?g)$/i.test(s.url.trim()) && (s.caption === undefined || typeof s.caption === "string"));
    if (!ok) fail(`screenshots is a list of {"url": "https://….png", "caption": "…"}`);
  }
  const list = (key, ok, what) => {
    if (!(key in row)) return;
    const v = row[key];
    if (!Array.isArray(v) || v.length === 0 || !v.every((x) => typeof x === "string" && ok(x)) || new Set(v).size !== v.length) fail(`${key} is ${what}, each once`);
  };
  list("categories", (c) => CATEGORIES.includes(c), `one or more of ${CATEGORIES.join(", ")}`);
  list("tags", (t) => t === t.toLowerCase() && tagOk(t), `up to ${MAX_TAGS} words in small letters`);
  if (Array.isArray(row.tags) && row.tags.length > MAX_TAGS) fail(`tags is at most ${MAX_TAGS} words`);
  list("permissions", (p) => PERMISSIONS.includes(p), `some of ${PERMISSIONS.join(", ")}`);
}

/** Check a release's marketplace fields. `belowKey` is the list's upper bound on the app's version: `below_version` (one app) or `below_versions` (per app, for `apps`). */
export function checkMarketRelease(rel, fail, { belowKey, apps = null }) {
  if ("api" in rel && !(Number.isInteger(rel.api) && rel.api >= 1)) fail("api is the plugin API its plugin.conf asks for, a whole number: 1");
  if ("signature" in rel && !(https(rel.signature) && rel.signature.trim().endsWith(".sig"))) fail("signature is the https address of the archive's .sig");
  if (!(belowKey in rel)) return;
  const b = rel[belowKey];
  const good = apps === null ? typeof b === "string" && appVersionOk(b.trim()) : isObject(b) && Object.entries(b).every(([app, v]) => apps.includes(app) && typeof v === "string" && appVersionOk(v.trim()));
  if (!good) fail(apps === null ? `${belowKey} is the first Rivet Shell it doesn't run on, as digits and dots (1.0.0)` : `${belowKey} is the first version of each app it doesn't run on, for apps it adds to: {"notes": "2.0.0"}`);
}

const rangeText = (min, below) => [min && `>=${min}`, below && `<${below}`].filter(Boolean).join(", ") || "*";

/**
 * What differs between a listing and a release's plugin.conf, each a sentence. A release's `api`
 * and app ranges are checked against its own plugin.conf; with `newest`, the listing's own fields
 * too. `minKey` and `belowKey` are the list's names for them; `shellApp` is the one app a
 * single-app list's `min_version` is for (`shell`).
 */
export function marketProblems(row, rel, body, { newest, minKey, belowKey, shellApp = null }) {
  const m = marketConf(body, row.id);
  const out = m.dropped.map((d) => `its plugin.conf has a line a list leaves out (${d})`);
  if ((rel.api ?? 1) !== m.api) out.push(`api is ${rel.api ?? 1}, its plugin.conf's ${m.api}`);
  for (const [app, range] of Object.entries(m.ranges)) {
    if (shellApp && app !== shellApp) continue;
    const pick = (key) => ((shellApp ? rel[key] : rel[key]?.[app]) ?? "").trim();
    const [min, below] = [pick(minKey), pick(belowKey)];
    if (min !== range.min || below !== range.below) out.push(`app.${app} in its plugin.conf is ${rangeText(range.min, range.below)}, the release's ${rangeText(min, below)}`);
  }
  if (!newest) return out;
  for (const key of ["publisher", "repository"]) if (key in row && row[key].trim() !== m[key]) out.push(`${key} is "${row[key]}", its plugin.conf's "${m[key]}"`);
  for (const key of ["categories", "tags", "permissions"]) {
    if (!(key in row)) continue;
    const a = [...row[key]].sort().join(", ");
    const b = [...m[key]].sort().join(", ");
    if (a !== b) out.push(`${key} is [${a}], its plugin.conf's [${b}]`);
  }
  if ("icon" in row && !m.icon) out.push("it has an icon, and its plugin.conf has no icon=");
  if ("screenshots" in row && row.screenshots.length !== m.screenshots.length) out.push(`it has ${row.screenshots.length} screenshots, its plugin.conf ${m.screenshots.length}`);
  return out;
}
