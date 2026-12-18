#!/usr/bin/env node
// Checks Rivet Shell's plugin list (shell/registry.json) with the rules the shell and the website
// use, and a little stricter: a listing either would quietly leave out fails here instead.
//
//   node scripts/check-shell.mjs                       shell/registry.json, and every release file
//   node scripts/check-shell.mjs --offline             the list alone, without the network
//   node scripts/check-shell.mjs --local my-list.json  a list of your own; it may use file:// addresses
//
// The rules come from rivetsoft/apps apps/rivet-shell/src/plugin_store.rs (parse, parse_release,
// install) and the website's src/data/plugin-model.ts. Change them together.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const localAt = args.indexOf("--local");
const local = localAt >= 0;
const file = local ? args[localAt + 1] : fileURLToPath(new URL("../shell/registry.json", import.meta.url));
const shown = local ? file : "shell/registry.json";
if (!file) {
  console.error("--local needs the list's file");
  process.exit(2);
}

const KEYS = ["id", "name", "description", "author", "homepage", "release"];
const MAX_BYTES = 33554432;
const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

const validId = (id) => /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id);
const addressOk = (url) => url.startsWith("https://") || (local && url.startsWith("file://"));
const text = (row, key) => (typeof row?.[key] === "string" ? row[key].trim() : "");

/** The ids of the plugins that come with Rivet Shell: a listing can't take one of them. */
async function bundledIds() {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "rivet-plugins-check" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch("https://api.github.com/repos/rivetsoft/apps/contents/apps/rivet-shell/data/plugins", {
    headers,
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`couldn't read Rivet Shell's own plugins (GitHub HTTP ${response.status})`);
  return new Set((await response.json()).filter((entry) => entry.type === "dir").map((entry) => entry.name));
}

async function bytes(url) {
  if (url.startsWith("file://")) return readFileSync(fileURLToPath(url));
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > MAX_BYTES) throw new Error(`bigger than ${MAX_BYTES} bytes, the most Rivet Shell downloads`);
  return body;
}

/** The release file's version, download and checksum, as the shell reads them. */
function readRelease(raw) {
  const version = text(raw, "version");
  const download = text(raw, "download");
  const sha256 = text(raw, "sha256").toLowerCase();
  const errors = [];
  if (version === "" || version.length > 40) errors.push("version must be set, at most 40 characters");
  if (!addressOk(download)) errors.push("download must be an https address");
  if (!/^[0-9a-f]{64}$/.test(sha256)) errors.push("sha256 must be the archive's SHA-256, 64 hex digits");
  return { version, download, sha256, errors };
}

/** plugin.conf's key=value lines, # comments skipped. */
function readConf(conf) {
  const found = {};
  for (const line of conf.split("\n")) {
    const trimmed = line.trim();
    const at = trimmed.indexOf("=");
    if (trimmed.startsWith("#") || at < 1) continue;
    found[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim();
  }
  return found;
}

/** Unpack the archive as the shell does, and return its plugin.conf, or throw why the shell would refuse it. */
function checkArchive(archive) {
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
    return readConf(readFileSync(conf, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let list;
try {
  list = JSON.parse(readFileSync(file, "utf8"));
} catch (error) {
  console.error(`${shown} isn't readable JSON: ${error.message}`);
  process.exit(1);
}
const rows = list?.plugins;
if (!Array.isArray(rows) || Object.keys(list).some((key) => key !== "plugins")) {
  console.error(`${shown} must be one object with a "plugins" array, and nothing else`);
  process.exit(1);
}

const seen = new Set();
const good = [];
rows.forEach((row, index) => {
  const where = `plugins[${index}]${typeof row?.id === "string" ? ` (${row.id})` : ""}`;
  if (!row || typeof row !== "object" || Array.isArray(row)) return fail(where, "a listing is an object");
  for (const key of Object.keys(row)) if (!KEYS.includes(key)) fail(where, `unknown field "${key}"; a listing has ${KEYS.join(", ")}`);
  for (const key of KEYS) if (typeof row[key] !== "string" || row[key].trim() === "") fail(where, `${key} is required`);
  const id = text(row, "id");
  if (id && !validId(id)) fail(where, "id is the folder it's installed as: small letters, digits, - and _, starting with a letter or digit, at most 40");
  if (seen.has(id)) fail(where, "id is listed twice");
  seen.add(id);
  const homepage = text(row, "homepage");
  if (homepage && !homepage.startsWith("https://")) fail(where, "homepage must be an https address");
  const release = text(row, "release");
  if (release && !addressOk(release)) fail(where, "release must be an https address");
  good.push({ where, row });
});

if (!offline && rows.length > 0) {
  let bundled = new Set();
  try {
    bundled = await bundledIds();
  } catch (error) {
    fail(shown, error.message);
  }
  for (const { where, row } of good) {
    const id = text(row, "id");
    if (bundled.has(id)) fail(where, "id is taken by a plugin that comes with Rivet Shell");
    const releaseUrl = text(row, "release");
    if (!addressOk(releaseUrl)) continue;
    let release;
    try {
      release = readRelease(JSON.parse((await bytes(releaseUrl)).toString("utf8")));
    } catch (error) {
      fail(where, `release file ${releaseUrl} isn't readable: ${error.message}`);
      continue;
    }
    if (release.errors.length) {
      for (const error of release.errors) fail(where, `release file: ${error}`);
      continue;
    }
    try {
      const archive = await bytes(release.download);
      const sum = createHash("sha256").update(archive).digest("hex");
      if (sum !== release.sha256) throw new Error(`its SHA-256 is ${sum}, not the release file's ${release.sha256}`);
      const conf = checkArchive(archive);
      if (!conf.exec) throw new Error("its plugin.conf has no exec= line");
      if ((conf.version ?? "") !== release.version) throw new Error(`its plugin.conf says version=${conf.version ?? ""}, the release file ${release.version}; Rivet Shell would offer it as an update forever`);
      console.log(`ok ${id} ${release.version}`);
    } catch (error) {
      fail(where, `download ${release.download}: ${error.message}`);
    }
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${shown}: ${rows.length} listing${rows.length === 1 ? "" : "s"}, all good${offline ? " (release files not read)" : ""}`);
