// Rivet Shell's plugin list: its rules, shared by the check and its tests.
//
// The rules come from rivetsoft/apps apps/rivet-shell/src/plugin_store.rs and the website's
// src/data/plugin-model.ts in rivetsoft/rivetsoft.github.io. Change them together.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MARKET_KEYS, MARKET_RELEASE_KEYS, checkMarketListing, checkMarketRelease } from "./market.mjs";

export const LISTING_KEYS = ["id", "name", "description", "author", "homepage", "license", "releases", "requires", ...MARKET_KEYS];
/** The fields a listing must have (`requires` is optional). */
const REQUIRED_KEYS = ["id", "name", "description", "author", "homepage", "license"];
export const REQUIRES_KEYS = ["program", "name"];

/** An official plugin's homepage is its folder here: `OFFICIAL_HOME` + its id. */
export const OFFICIAL_HOME = "https://github.com/rivetsoft/plugins/tree/main/shell/plugins/";
/** A download at this address is a file in this repository, read from the checkout. */
export const REPO_RAW = "https://raw.githubusercontent.com/rivetsoft/plugins/main/";
export const isOfficial = (row) => typeof row?.homepage === "string" && row.homepage.trim() === OFFICIAL_HOME + row.id;
export const RELEASE_KEYS = ["version", "download", "sha256", "min_version", "below_version", ...MARKET_RELEASE_KEYS];
export const REVOKED_KEYS = ["id", "versions", "reason"];
export const MAX_BYTES = 33554432;

/** Rivet Shell 0.6.0 and earlier read the v1 list (apps' plugins/registry.json, a copy of shell/v1). */
export const V1_SHELL = "0.6.0";
export const V1_BASE = "https://raw.githubusercontent.com/rivetsoft/plugins/main/shell/v1";

/**
 * Licenses a listed plugin may use: OSI-approved, as SPDX ids. A listing's license is one of these,
 * or several joined with OR or AND.
 */
export const LICENSES = [
  "0BSD", "AFL-3.0", "AGPL-3.0-only", "AGPL-3.0-or-later", "Apache-2.0", "Artistic-2.0", "BSD-2-Clause",
  "BSD-3-Clause", "BSL-1.0", "CDDL-1.0", "EPL-2.0", "EUPL-1.2", "GPL-2.0-only", "GPL-2.0-or-later",
  "GPL-3.0-only", "GPL-3.0-or-later", "ISC", "LGPL-2.1-only", "LGPL-2.1-or-later", "LGPL-3.0-only",
  "LGPL-3.0-or-later", "MIT", "MIT-0", "MPL-2.0", "MS-PL", "NCSA", "OSL-3.0", "PostgreSQL", "UPL-1.0",
  "Unlicense", "Zlib",
];

export const validId = (id) => /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id);
const text = (row, key) => (typeof row?.[key] === "string" ? row[key].trim() : "");
export const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** An SPDX expression of allowed licenses: `MIT`, `MIT OR Apache-2.0`, `(MIT OR Apache-2.0) AND Zlib`. */
export function licenseOk(expression) {
  const words = expression.replace(/[()]/g, " ").trim().split(/\s+/);
  if (words.length === 0 || words[0] === "") return false;
  return words.every((word, i) => (i % 2 === 0 ? LICENSES.includes(word) : word === "OR" || word === "AND")) && words.length % 2 === 1;
}

/** A shell version as the list writes it: digits and dots. */
export const versionOk = (v) => /^\d{1,6}(\.\d{1,6}){0,3}$/.test(v);

/** Dotted numbers compared part by part; a missing part is 0. */
export function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  return 0;
}

/** Is this release revoked by revoked.json? */
export function revoked(revokedRows, id, version) {
  return revokedRows.some((r) => r.id === id && (!Array.isArray(r.versions) || r.versions.length === 0 || r.versions.includes(version)));
}

/**
 * Check the list's shape, without the network. `local` allows file:// downloads, for a list of
 * an author's own. Returns the problems, each "where: what".
 */
export function checkList(list, { local = false } = {}) {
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
    if ("release" in row) fail(where, `"release" is gone: put each version in "releases", with its download and sha256 (see shell/README.md)`);
    for (const key of Object.keys(row)) if (!LISTING_KEYS.includes(key) && key !== "release") fail(where, `unknown field "${key}"; a listing has ${LISTING_KEYS.join(", ")}`);
    for (const key of REQUIRED_KEYS) if (typeof row[key] !== "string" || row[key].trim() === "") fail(where, `${key} is required`);
    if ("requires" in row) {
      const req = row.requires;
      if (!isObject(req) || Object.keys(req).some((k) => !REQUIRES_KEYS.includes(k)) || !/^[A-Za-z0-9._+-]{1,64}$/.test(text(req, "program")) || text(req, "name") === "") {
        fail(where, `requires is the app it needs: {"program": "rivet-ftp", "name": "Rivet FTP"}, the program's name (no path) and the app's`);
      }
    }
    const id = text(row, "id");
    if (id && !validId(id)) fail(where, "id is the folder it's installed as: small letters, digits, - and _, starting with a letter or digit, at most 40");
    if (id && seen.has(id)) fail(where, "id is listed twice");
    seen.add(id);
    const homepage = text(row, "homepage");
    if (homepage && !homepage.startsWith("https://")) fail(where, "homepage must be an https address");
    const license = text(row, "license");
    if (license && !licenseOk(license)) fail(where, `license must be an OSI-approved SPDX id, or several joined with OR or AND (allowed: ${LICENSES.join(", ")})`);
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
      if (!addressOk(text(rel, "download"))) fail(at, "download must be an https address");
      if (!/^[0-9a-f]{64}$/.test(text(rel, "sha256").toLowerCase())) fail(at, "sha256 must be the archive's SHA-256, 64 hex digits");
      if ("min_version" in rel && !(typeof rel.min_version === "string" && versionOk(rel.min_version.trim()))) fail(at, "min_version is the oldest Rivet Shell it runs on, as digits and dots (0.7.0)");
      checkMarketRelease(rel, (what) => fail(at, what), { belowKey: "below_version" });
      if (before !== null && versionOk(before) && versionOk(version) && compareVersions(version, before) >= 0) fail(at, `releases are newest first: ${version} comes after ${before}`);
      before = version;
    });
  });
  return problems;
}

/** Check revoked.json's shape. */
export function checkRevoked(doc) {
  const problems = [];
  const fail = (where, what) => problems.push(`${where}: ${what}`);
  if (!isObject(doc) || !Array.isArray(doc.revoked) || Object.keys(doc).some((k) => k !== "revoked")) {
    return [`revoked.json must be one object with a "revoked" array, and nothing else`];
  }
  doc.revoked.forEach((row, index) => {
    const where = `revoked[${index}]${typeof row?.id === "string" ? ` (${row.id})` : ""}`;
    if (!isObject(row)) return fail(where, "an entry is an object");
    for (const key of Object.keys(row)) if (!REVOKED_KEYS.includes(key)) fail(where, `unknown field "${key}"; an entry has ${REVOKED_KEYS.join(", ")}`);
    if (!validId(text(row, "id"))) fail(where, "id must be a plugin's id");
    if ("versions" in row && !(Array.isArray(row.versions) && row.versions.every((v) => typeof v === "string" && v.trim() !== ""))) fail(where, "versions is a list of versions; leave it out to revoke every version");
    if (text(row, "reason") === "") fail(where, "reason is required: one sentence people see in Settings");
  });
  return problems;
}

/**
 * The v1 list and release files for Rivet Shell 0.6.0 and earlier: each listing's newest release
 * that isn't revoked and runs on 0.6.0, pinned in a release file in this repository.
 */
export function v1Files(list, revokedRows) {
  const plugins = [];
  const files = {};
  for (const row of list.plugins) {
    const release = row.releases.find((r) => (!r.min_version || compareVersions(r.min_version.trim(), V1_SHELL) <= 0) && !revoked(revokedRows, row.id, r.version.trim()));
    if (!release) continue;
    plugins.push({ id: row.id, name: row.name, description: row.description, author: row.author, homepage: row.homepage, release: `${V1_BASE}/${row.id}.json` });
    files[`${row.id}.json`] = json({ version: release.version.trim(), download: release.download.trim(), sha256: release.sha256.trim().toLowerCase() });
  }
  files["registry.json"] = json({ plugins });
  return files;
}

export const json = (v) => `${JSON.stringify(v, null, 2)}\n`;

/** A download, read whole: an https address, or a file:// one for a local list. */
export async function bytes(url) {
  if (url.startsWith("file://")) return readFileSync(fileURLToPath(url));
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > MAX_BYTES) throw new Error(`bigger than ${MAX_BYTES} bytes, the most Rivet Shell downloads`);
  return body;
}

/** Every file under `dir` (paths relative to it, sorted): its bytes and whether it's runnable. Links are refused. */
export function treeOf(dir) {
  const out = {};
  const walk = (at, rel) => {
    for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(at, entry.name);
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path, name);
      else if (entry.isFile()) out[name] = { body: readFileSync(path).toString("base64"), runs: (statSync(path).mode & 0o111) !== 0 };
      else out[name] = { link: true };
    }
  };
  walk(dir, "");
  return out;
}

/** What differs between two trees from `treeOf`, as file names (empty: the same). */
export function treeDiff(a, b) {
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return names.filter((n) => !a[n] || !b[n] || a[n].link || b[n].link || a[n].body !== b[n].body || a[n].runs !== b[n].runs);
}

/** plugin.conf's key=value lines, # comments skipped. */
export function readConf(conf) {
  const found = {};
  for (const line of conf.split("\n")) {
    const trimmed = line.trim();
    const at = trimmed.indexOf("=");
    if (trimmed.startsWith("#") || at < 1) continue;
    found[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim();
  }
  return found;
}

/**
 * Unpack the archive as the shell does, and return its plugin.conf, or throw why the shell would
 * refuse it. With `source`, a folder, the plugin in the archive must be exactly that folder's files.
 * With `body`, its plugin.conf's text too, as `{ body, conf }`.
 */
export function checkArchive(archive, source = null, { body = false } = {}) {
  if (archive.length > MAX_BYTES) throw new Error(`bigger than ${MAX_BYTES} bytes, the most Rivet Shell downloads`);
  const dir = mkdtempSync(join(tmpdir(), "rivet-plugin-"));
  try {
    const path = join(dir, "download.tar.gz");
    writeFileSync(path, archive);
    let names;
    try {
      names = execFileSync("tar", ["-tzf", path], { encoding: "utf8" }).split("\n").filter(Boolean);
    } catch {
      throw new Error("the download isn't a .tar.gz");
    }
    if (names.length === 0) throw new Error("the archive is empty");
    if (names.some((name) => name.startsWith("/") || name.split("/").includes(".."))) throw new Error("the archive has a path that reaches outside its folder");
    const unpacked = join(dir, "unpacked");
    execFileSync("mkdir", [unpacked]);
    execFileSync("tar", ["-xzf", path, "-C", unpacked, "--no-same-owner", "--no-same-permissions"]);
    const top = names.filter((name) => /^(\.\/)?plugin\.conf$/.test(name));
    const inner = names.filter((name) => /^(\.\/)?[^/]+\/plugin\.conf$/.test(name));
    const conf = top.length ? join(unpacked, "plugin.conf") : inner.length ? join(unpacked, inner[0]) : null;
    if (!conf) throw new Error("the archive has no plugin.conf, at its top or in one folder");
    const links = execFileSync("find", [join(conf, ".."), "-type", "l", "-printf", "%l\\n"], { encoding: "utf8" }).split("\n").filter(Boolean);
    if (links.some((target) => target.startsWith("/") || target.split("/").includes(".."))) throw new Error("the plugin has a link to somewhere outside its own folder");
    const odd = execFileSync("find", [join(conf, ".."), "!", "-type", "f", "!", "-type", "d", "!", "-type", "l"], { encoding: "utf8" }).trim();
    if (odd) throw new Error("the plugin has something in it that isn't a file, a folder or a link");
    if (source) {
      const differ = treeDiff(treeOf(join(conf, "..")), treeOf(source));
      if (differ.length) throw new Error(`it isn't the source in this repository: ${differ.join(", ")} differ`);
    }
    const text = readFileSync(conf, "utf8");
    return body ? { body: text, conf: readConf(text) } : readConf(text);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
