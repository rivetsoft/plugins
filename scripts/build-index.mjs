#!/usr/bin/env node
// Makes the marketplace index (index.json) from apps/registry.json and shell/registry.json, with
// their revoked.json: every listing in one file, each naming the apps it's for.
//
//   node scripts/build-index.mjs           write index.json
//   node scripts/build-index.mjs --check   fail when index.json isn't what the lists make
//
// Each list is checked first with its own rules (scripts/lib/apps.mjs, scripts/lib/shell.mjs),
// without the network: the downloads are check-apps.mjs's and check-shell.mjs's to read. The
// index's shape is in scripts/lib/index.mjs.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkAppsList } from "./lib/apps.mjs";
import { checkList, checkRevoked, json } from "./lib/shell.mjs";
import { LISTS, buildIndex, indexProblems } from "./lib/index.mjs";

const check = process.argv.slice(2).includes("--check");
const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "index.json");

function readJson(rel) {
  try {
    return JSON.parse(readFileSync(join(root, rel), "utf8"));
  } catch (error) {
    console.error(`${rel} isn't readable JSON: ${error.message}`);
    process.exit(1);
  }
}

const lists = {};
const problems = [];
for (const [name, file] of Object.entries(LISTS)) {
  const list = readJson(file);
  const revokedFile = file.replace("registry.json", "revoked.json");
  const revoked = readJson(revokedFile);
  problems.push(...(name === "shell" ? checkList(list) : checkAppsList(list)).map((p) => `${file}: ${p}`), ...checkRevoked(revoked).map((p) => `${revokedFile}: ${p}`));
  lists[name] = { list, revoked: revoked.revoked };
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const index = buildIndex(lists);
const between = indexProblems(index);
if (between.length) {
  console.error(between.join("\n"));
  process.exit(1);
}
const body = json(index);
const counts = Object.keys(LISTS).map((name) => `${index.plugins.filter((p) => p.list === name).length} from ${name}/`).join(", ");
if (check) {
  if (!existsSync(out) || readFileSync(out, "utf8") !== body) {
    console.error("index.json is out of date: run node scripts/build-index.mjs and commit it");
    process.exit(1);
  }
  console.log(`index.json: ${index.plugins.length} listings (${counts}), ${index.revoked.length} revoked, up to date`);
} else {
  writeFileSync(out, body);
  console.log(`index.json: ${index.plugins.length} listings (${counts}), ${index.revoked.length} revoked, written`);
}
