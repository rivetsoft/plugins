#!/usr/bin/env node
// Checks Rivet Shell's plugin list (shell/registry.json), its revocations (shell/revoked.json) and
// the copy for older shells (shell/v1/), with the rules the shell and the website use, and a little
// stricter: a listing either would quietly leave out fails here instead.
//
//   node scripts/check-shell.mjs                       everything, and every release's download
//   node scripts/check-shell.mjs --offline             the files alone, without the network
//   node scripts/check-shell.mjs --local my-list.json  a list of your own; it may use file:// addresses
//   node scripts/check-shell.mjs --write-v1            write shell/v1/ from the list
//   node scripts/check-shell.mjs --mirror              also compare rivetsoft/apps' plugins/registry.json with shell/v1
//
// The official plugins' source is in shell/plugins/ID and their archives in shell/releases: each
// official listing's newest release must hold exactly that folder, and an archive once published
// never changes.
//
// The rules are in scripts/lib/shell.mjs.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OFFICIAL_HOME, REPO_RAW, bytes, checkArchive, checkList, checkRevoked, isOfficial, readConf, revoked, v1Files } from "./lib/shell.mjs";
import { coverProblems, marketProblems } from "./lib/market.mjs";

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const writeV1 = args.includes("--write-v1");
const mirror = args.includes("--mirror");
const localAt = args.indexOf("--local");
const local = localAt >= 0;
const root = fileURLToPath(new URL("..", import.meta.url));
const file = local ? args[localAt + 1] : join(root, "shell/registry.json");
if (!file) {
  console.error("--local needs the list's file");
  process.exit(2);
}
const shown = local ? file : "shell/registry.json";
const revokedFile = join(dirname(file), "revoked.json");
const v1Dir = join(root, "shell/v1");

const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

function readJson(path, name) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`${name} isn't readable JSON: ${error.message}`);
    process.exit(1);
  }
}

const list = readJson(file, shown);
const listProblems = checkList(list, { local });
if (listProblems.length) {
  console.error(listProblems.join("\n"));
  process.exit(1);
}
let revokedRows = [];
if (existsSync(revokedFile) || !local) {
  const doc = readJson(revokedFile, local ? revokedFile : "shell/revoked.json");
  const bad = checkRevoked(doc);
  if (bad.length) {
    console.error(bad.join("\n"));
    process.exit(1);
  }
  revokedRows = doc.revoked;
}

if (!local) {
  const want = v1Files(list, revokedRows);
  if (writeV1) {
    rmSync(v1Dir, { recursive: true, force: true });
    mkdirSync(v1Dir, { recursive: true });
    for (const [name, body] of Object.entries(want)) writeFileSync(join(v1Dir, name), body);
    console.log(`shell/v1: ${Object.keys(want).length - 1} listing(s) written`);
    process.exit(0);
  }
  const have = existsSync(v1Dir) ? readdirSync(v1Dir) : [];
  const stale = have.filter((name) => !(name in want)).concat(Object.keys(want).filter((name) => !have.includes(name) || readFileSync(join(v1Dir, name), "utf8") !== want[name]));
  if (stale.length) fail("shell/v1", `out of date (${stale.join(", ")}): run node scripts/check-shell.mjs --write-v1 and commit it`);
}

// The official plugins: their folders here, their listings, and their archives.
const pluginsDir = join(root, "shell/plugins");
const releasesDir = join(root, "shell/releases");
const coversDir = join(root, "shell/covers");
if (!local) {
  // An official plugin's cover is shell/covers/ID.png, drawn by scripts/covers.mjs.
  const covers = existsSync(coversDir) ? readdirSync(coversDir).filter((n) => !n.startsWith(".")) : [];
  for (const [index, row] of list.plugins.entries()) {
    if (!isOfficial(row)) continue;
    const where = `plugins[${index}] (${row.id})`;
    const want = `${REPO_RAW}shell/covers/${row.id}.png`;
    if (typeof row.cover !== "string" || row.cover.trim() !== want) fail(where, `an official listing's cover must be ${want}`);
    else if (!covers.includes(`${row.id}.png`)) fail(where, `shell/covers/${row.id}.png is missing: draw it with node scripts/covers.mjs ${row.id}`);
    else for (const p of coverProblems(readFileSync(join(coversDir, `${row.id}.png`)), want)) fail(where, p);
  }
  for (const name of covers) if (!list.plugins.some((row) => isOfficial(row) && `${row.id}.png` === name)) fail(`shell/covers/${name}`, "no official listing uses this cover");
}
if (!local) {
  const folders = existsSync(pluginsDir) ? readdirSync(pluginsDir).filter((n) => !n.startsWith(".")) : [];
  const archives = existsSync(releasesDir) ? readdirSync(releasesDir).filter((n) => !n.startsWith(".")) : [];
  const named = new Set();
  for (const [index, row] of list.plugins.entries()) {
    const where = `plugins[${index}] (${row.id})`;
    if (!isOfficial(row)) {
      if (row.homepage.trim().startsWith(OFFICIAL_HOME)) fail(where, `homepage is an official plugin's folder; an official listing's homepage is ${OFFICIAL_HOME}${row.id}`);
      continue;
    }
    const dir = join(pluginsDir, row.id);
    if (!existsSync(join(dir, "plugin.conf"))) {
      fail(where, `an official listing's source is shell/plugins/${row.id}, which has no plugin.conf`);
      continue;
    }
    const conf = readConf(readFileSync(join(dir, "plugin.conf"), "utf8"));
    const newest = row.releases[0].version.trim();
    if ((conf.version ?? "") !== newest) fail(where, `shell/plugins/${row.id}/plugin.conf says version=${conf.version ?? ""}, its newest release ${newest}: add a release for the source as it is`);
    if ((conf.name ?? "") !== row.name.trim()) fail(where, `name is "${row.name}", its plugin.conf's "${conf.name ?? ""}"`);
    if ((conf.description ?? "").replace(/\.$/, "") !== row.description.trim().replace(/\.$/, "")) fail(where, "description isn't its plugin.conf's");
    const wants = row.requires ? `${row.requires.program.trim()}|${row.requires.name.trim()}` : "";
    if ((conf.requires ?? "") !== wants) fail(where, `requires and its plugin.conf's requires= differ ("${wants}", "${conf.requires ?? ""}")`);
    for (const release of row.releases) {
      const file = `${row.id}-${release.version.trim()}.tar.gz`;
      named.add(file);
      if (release.download.trim() !== `${REPO_RAW}shell/releases/${file}`) fail(where, `release ${release.version}'s download is ${REPO_RAW}shell/releases/${file}`);
      else if (!archives.includes(file)) fail(where, `shell/releases/${file} is missing`);
    }
  }
  for (const id of folders) if (!list.plugins.some((row) => row.id === id && isOfficial(row))) fail(`shell/plugins/${id}`, "has no official listing in shell/registry.json");
  for (const file of archives) if (!named.has(file)) fail(`shell/releases/${file}`, "no release in the list names it");
  // A published archive never changes: its checksum is pinned in shells that read the list before.
  if (process.env.GITHUB_BASE_REF) {
    for (const file of archives) {
      let before = null;
      try {
        before = execFileSync("git", ["show", `origin/${process.env.GITHUB_BASE_REF}:shell/releases/${file}`], { cwd: root, maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
      } catch {}
      if (before && !before.equals(readFileSync(join(releasesDir, file)))) fail(`shell/releases/${file}`, "was changed: a published archive stays as it is; add a new release instead");
    }
  }
}

/** A download: a file in this repository is read from the checkout, so a pull request's own archives are checked before they're on main. */
function download(url) {
  if (!local && url.startsWith(REPO_RAW)) {
    const rel = url.slice(REPO_RAW.length);
    if (rel.split("/").includes("..")) throw new Error("the address reaches outside the repository");
    return readFileSync(join(root, rel));
  }
  return bytes(url);
}

/** Bundled plugin ids: a listing can't take one of them. */
async function bundledIds() {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "rivet-plugins-check" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch("https://api.github.com/repos/rivetsoft/apps/contents/apps/rivet-shell/data/plugins", { headers, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`couldn't read Rivet Shell's own plugins (GitHub HTTP ${response.status})`);
  return new Set((await response.json()).filter((entry) => entry.type === "dir").map((entry) => entry.name));
}

if (!offline && list.plugins.length > 0) {
  let bundled = new Set();
  try {
    bundled = await bundledIds();
  } catch (error) {
    fail(shown, error.message);
  }
  for (const [index, row] of list.plugins.entries()) {
    const where = `plugins[${index}] (${row.id})`;
    // An official plugin that came with older shells keeps its id here.
    const official = !local && isOfficial(row);
    if (bundled.has(row.id) && !official) fail(where, "id is taken by a plugin that comes with Rivet Shell");
    if (!official && typeof row.cover === "string") {
      try {
        const problems = coverProblems(await download(row.cover.trim()), row.cover);
        if (problems.length) fail(where, problems.join("; "));
      } catch (error) {
        fail(where, `cover ${row.cover}: ${error.message}`);
      }
    }
    for (const [ri, release] of row.releases.entries()) {
      const at = `${where} releases[${ri}] ${release.version}`;
      try {
        const archive = await download(release.download.trim());
        const sum = createHash("sha256").update(archive).digest("hex");
        if (sum !== release.sha256.trim().toLowerCase()) throw new Error(`its SHA-256 is ${sum}, not the listing's ${release.sha256}`);
        const { body, conf } = checkArchive(archive, official && ri === 0 ? join(pluginsDir, row.id) : null, { body: true });
        if (!conf.exec) throw new Error("its plugin.conf has no exec= line");
        const market = marketProblems(row, release, body, { newest: ri === 0, minKey: "min_version", belowKey: "below_version", shellApp: "shell" });
        if (market.length) throw new Error(market.join("; "));
        if ((conf.version ?? "") !== release.version.trim()) throw new Error(`its plugin.conf says version=${conf.version ?? ""}, the listing ${release.version}; Rivet Shell would offer it as an update forever`);
        console.log(`ok ${row.id} ${release.version}${revoked(revokedRows, row.id, release.version) ? " (revoked)" : ""}`);
      } catch (error) {
        fail(at, `download ${release.download}: ${error.message}`);
      }
    }
  }
}

if (mirror && !offline) {
  const url = "https://raw.githubusercontent.com/rivetsoft/apps/main/plugins/registry.json";
  try {
    const theirs = JSON.stringify(JSON.parse((await bytes(url)).toString("utf8")));
    const ours = JSON.stringify(JSON.parse(readFileSync(join(v1Dir, "registry.json"), "utf8")));
    if (theirs !== ours) fail("rivetsoft/apps plugins/registry.json", "differs from shell/v1/registry.json: copy it there in a pull request on rivetsoft/apps, for Rivet Shell 0.6.0 and earlier");
    else console.log("ok rivetsoft/apps plugins/registry.json matches shell/v1/registry.json");
  } catch (error) {
    fail(url, `isn't readable: ${error.message}`);
  }
}

// On a pull request: what it adds, for whoever reviews it.
if (!local && process.env.GITHUB_BASE_REF && process.env.GITHUB_STEP_SUMMARY) {
  let before = { plugins: [] };
  try {
    before = JSON.parse(execFileSync("git", ["show", `origin/${process.env.GITHUB_BASE_REF}:shell/registry.json`], { encoding: "utf8", cwd: root }));
  } catch {}
  const old = new Map((before.plugins ?? []).map((row) => [row.id, row]));
  const lines = [];
  for (const row of list.plugins) {
    const was = old.get(row.id);
    const oldVersions = new Set((was?.releases ?? []).map((r) => r.version));
    const added = row.releases.filter((r) => !oldVersions.has(r.version));
    if (!was) lines.push(`- **New plugin: ${row.name}** (\`${row.id}\`) by ${row.author}, ${row.license}. Source: ${row.homepage}`);
    for (const r of added) lines.push(`  - ${was ? `**${row.id}**: new release` : "release"} ${r.version}${r.min_version ? ` (Rivet Shell ${r.min_version} or later)` : ""}: ${r.download}`);
    for (const key of ["name", "description", "author", "homepage", "license"]) if (was && was[key] !== row[key]) lines.push(`- **${row.id}**: ${key} changes from "${was[key]}" to "${row[key]}"`);
    old.delete(row.id);
  }
  for (const id of old.keys()) lines.push(`- **${id}** is taken out of the list`);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## What this changes\n\n${lines.length ? lines.join("\n") : "No listing changes."}\n\n${problems.length ? `## Problems\n\n${problems.map((p) => `- ${p}`).join("\n")}\n` : ""}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${shown}: ${list.plugins.length} listing${list.plugins.length === 1 ? "" : "s"}, ${revokedRows.length} revoked, all good${offline ? " (downloads not read)" : ""}`);
