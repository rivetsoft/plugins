#!/usr/bin/env node
// Checks the Rivet apps' plugin list (apps/registry.json) and its revocations (apps/revoked.json),
// with the rules the apps use (rivetsoft/apps crates/rivet-ext), and a little stricter: a listing
// or a plugin.conf line the apps would quietly leave out fails here instead.
//
//   node scripts/check-apps.mjs                       everything, and every release's download
//   node scripts/check-apps.mjs --offline             the files alone, without the network
//   node scripts/check-apps.mjs --local my-list.json  a list of your own; it may use file:// addresses
//
// The official plugins' source is in apps/plugins/ID and their archives in apps/releases: each
// official listing's newest release must hold exactly that folder, and an archive once published
// never changes.
//
// The rules are in scripts/lib/apps.mjs.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_RAW, bytes, checkArchive, checkRevoked, readConf, revoked } from "./lib/shell.mjs";
import { OFFICIAL_HOME, checkAppsList, confProblems, isOfficial } from "./lib/apps.mjs";
import { coverProblems, marketProblems } from "./lib/market.mjs";

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const localAt = args.indexOf("--local");
const local = localAt >= 0;
const root = fileURLToPath(new URL("..", import.meta.url));
const file = local ? args[localAt + 1] : join(root, "apps/registry.json");
if (!file) {
  console.error("--local needs the list's file");
  process.exit(2);
}
const shown = local ? file : "apps/registry.json";
const revokedFile = join(dirname(file), "revoked.json");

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
const listProblems = checkAppsList(list, { local });
if (listProblems.length) {
  console.error(listProblems.join("\n"));
  process.exit(1);
}
let revokedRows = [];
if (existsSync(revokedFile) || !local) {
  const doc = readJson(revokedFile, local ? revokedFile : "apps/revoked.json");
  const bad = checkRevoked(doc);
  if (bad.length) {
    console.error(bad.join("\n"));
    process.exit(1);
  }
  revokedRows = doc.revoked;
}

// The official plugins: their folders here, their listings, and their archives.
const pluginsDir = join(root, "apps/plugins");
const releasesDir = join(root, "apps/releases");
const coversDir = join(root, "apps/covers");
if (!local) {
  // An official plugin's cover is apps/covers/ID.png, drawn by scripts/covers.mjs.
  const covers = existsSync(coversDir) ? readdirSync(coversDir).filter((n) => !n.startsWith(".")) : [];
  for (const [index, row] of list.plugins.entries()) {
    if (!isOfficial(row)) continue;
    const where = `plugins[${index}] (${row.id})`;
    const want = `${REPO_RAW}apps/covers/${row.id}.png`;
    if (typeof row.cover !== "string" || row.cover.trim() !== want) fail(where, `an official listing's cover must be ${want}`);
    else if (!covers.includes(`${row.id}.png`)) fail(where, `apps/covers/${row.id}.png is missing: draw it with node scripts/covers.mjs ${row.id}`);
    else for (const p of coverProblems(readFileSync(join(coversDir, `${row.id}.png`)), want)) fail(where, p);
  }
  for (const name of covers) if (!list.plugins.some((row) => isOfficial(row) && `${row.id}.png` === name)) fail(`apps/covers/${name}`, "no official listing uses this cover");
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
      fail(where, `an official listing's source is apps/plugins/${row.id}, which has no plugin.conf`);
      continue;
    }
    const body = readFileSync(join(dir, "plugin.conf"), "utf8");
    const conf = readConf(body);
    for (const p of confProblems(body, row.apps)) fail(where, `apps/plugins/${row.id}: ${p}`);
    const newest = row.releases[0].version.trim();
    if ((conf.version ?? "") !== newest) fail(where, `apps/plugins/${row.id}/plugin.conf says version=${conf.version ?? ""}, its newest release ${newest}: add a release for the source as it is`);
    if ((conf.name ?? "") !== row.name.trim()) fail(where, `name is "${row.name}", its plugin.conf's "${conf.name ?? ""}"`);
    if ((conf.description ?? "").replace(/\.$/, "") !== row.description.trim().replace(/\.$/, "")) fail(where, "description isn't its plugin.conf's");
    const wants = row.requires ? `${row.requires.program.trim()}|${row.requires.name.trim()}` : "";
    if ((conf.requires ?? "") !== wants) fail(where, `requires and its plugin.conf's requires= differ ("${wants}", "${conf.requires ?? ""}")`);
    for (const release of row.releases) {
      const name = `${row.id}-${release.version.trim()}.tar.gz`;
      named.add(name);
      if (release.download.trim() !== `${REPO_RAW}apps/releases/${name}`) fail(where, `release ${release.version}'s download is ${REPO_RAW}apps/releases/${name}`);
      else if (!archives.includes(name)) fail(where, `apps/releases/${name} is missing`);
    }
  }
  for (const id of folders) if (!list.plugins.some((row) => row.id === id && isOfficial(row))) fail(`apps/plugins/${id}`, "has no official listing in apps/registry.json");
  for (const name of archives) if (!named.has(name)) fail(`apps/releases/${name}`, "no release in the list names it");
  // A published archive never changes: its checksum is pinned in apps that read the list before.
  if (process.env.GITHUB_BASE_REF) {
    for (const name of archives) {
      let before = null;
      try {
        before = execFileSync("git", ["show", `origin/${process.env.GITHUB_BASE_REF}:apps/releases/${name}`], { cwd: root, maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
      } catch {}
      if (before && !before.equals(readFileSync(join(releasesDir, name)))) fail(`apps/releases/${name}`, "was changed: a published archive stays as it is; add a new release instead");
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

if (!offline) {
  for (const [index, row] of list.plugins.entries()) {
    const where = `plugins[${index}] (${row.id})`;
    const official = !local && isOfficial(row);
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
        const { body } = checkArchive(archive, official && ri === 0 ? join(pluginsDir, row.id) : null, { body: true });
        const conf = readConf(body);
        const bad = [...confProblems(body, row.apps), ...marketProblems(row, release, body, { newest: ri === 0, minKey: "min_versions", belowKey: "below_versions" })];
        if (bad.length) throw new Error(bad.join("; "));
        if ((conf.version ?? "") !== release.version.trim()) throw new Error(`its plugin.conf says version=${conf.version ?? ""}, the listing ${release.version}; the apps would offer it as an update forever`);
        console.log(`ok ${row.id} ${release.version}${revoked(revokedRows, row.id, release.version) ? " (revoked)" : ""}`);
      } catch (error) {
        fail(at, `download ${release.download}: ${error.message}`);
      }
    }
  }
}

// On a pull request: what it adds, for whoever reviews it.
if (!local && process.env.GITHUB_BASE_REF && process.env.GITHUB_STEP_SUMMARY) {
  let before = { plugins: [] };
  try {
    before = JSON.parse(execFileSync("git", ["show", `origin/${process.env.GITHUB_BASE_REF}:apps/registry.json`], { encoding: "utf8", cwd: root }));
  } catch {}
  const old = new Map((before.plugins ?? []).map((row) => [row.id, row]));
  const lines = [];
  for (const row of list.plugins) {
    const was = old.get(row.id);
    const oldVersions = new Set((was?.releases ?? []).map((r) => r.version));
    const added = row.releases.filter((r) => !oldVersions.has(r.version));
    if (!was) lines.push(`- **New apps plugin: ${row.name}** (\`${row.id}\`) for ${row.apps.join(", ")}, by ${row.author}, ${row.license}. Source: ${row.homepage}`);
    for (const r of added) lines.push(`  - ${was ? `**${row.id}**: new release` : "release"} ${r.version}${r.min_versions ? ` (${Object.entries(r.min_versions).map(([a, v]) => `${a} ${v}`).join(", ")} or later)` : ""}: ${r.download}`);
    for (const key of ["name", "description", "author", "homepage", "license"]) if (was && was[key] !== row[key]) lines.push(`- **${row.id}**: ${key} changes from "${was[key]}" to "${row[key]}"`);
    if (was && JSON.stringify(was.apps) !== JSON.stringify(row.apps)) lines.push(`- **${row.id}**: apps change from ${was.apps?.join(", ")} to ${row.apps.join(", ")}`);
    old.delete(row.id);
  }
  for (const id of old.keys()) lines.push(`- **${id}** is taken out of the list`);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## What this changes in apps/\n\n${lines.length ? lines.join("\n") : "No listing changes."}\n\n${problems.length ? `## Problems\n\n${problems.map((p) => `- ${p}`).join("\n")}\n` : ""}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${shown}: ${list.plugins.length} listing${list.plugins.length === 1 ? "" : "s"}, ${revokedRows.length} revoked, all good${offline ? " (downloads not read)" : ""}`);
