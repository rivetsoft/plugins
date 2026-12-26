// node --test scripts/index.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkAppsList } from "./lib/apps.mjs";
import { checkList } from "./lib/shell.mjs";
import { PERMISSIONS, SHELL_PERMISSIONS } from "./lib/market.mjs";
import { INDEX_FORMAT, buildIndex, indexEntry, indexProblems } from "./lib/index.mjs";

const SUM = "a".repeat(64);
const appsRow = (over = {}) => ({
  id: "case",
  name: "Change Case",
  description: "Turns the selected text uppercase, lowercase or Title Case",
  author: "Someone",
  homepage: "https://example.com/case",
  license: "MIT",
  apps: ["notes", "edit"],
  cover: "https://example.com/case.png",
  permissions: ["read", "write"],
  screenshots: [{ url: "https://example.com/notes.png", caption: "In Notes" }],
  releases: [{ version: "1.1.0", download: "https://example.com/case-1.1.0.tar.gz", sha256: SUM.toUpperCase(), api: 2, min_versions: { notes: "0.8.0" }, below_versions: { notes: "2.0.0" } }],
  ...over,
});
const shellRow = (over = {}) => ({
  id: "weather",
  name: "Weather",
  description: "The weather on the panel.",
  author: "Someone Else",
  homepage: "https://github.com/rivetsoft/plugins/tree/main/shell/plugins/weather",
  license: "MIT",
  requires: { program: "rivet-notes", name: "Rivet Notes" },
  cover: "https://example.com/weather.webp",
  releases: [
    { version: "1.1", download: "https://example.com/weather-1.1.tar.gz", sha256: SUM, min_version: "0.7.0", below_version: "1.0.0" },
    { version: "1.0", download: "https://example.com/weather-1.0.tar.gz", sha256: SUM },
  ],
  ...over,
});

test("a listing from each list names its apps, its API and each app's versions", () => {
  assert.deepEqual(checkAppsList({ plugins: [appsRow()] }), []);
  assert.deepEqual(checkList({ plugins: [shellRow()] }), []);
  const a = indexEntry("apps", appsRow());
  assert.deepEqual([a.list, a.apps, a.official, a.permissions], ["apps", ["notes", "edit"], false, ["read", "write"]]);
  assert.deepEqual(a.releases, [{ version: "1.1.0", download: "https://example.com/case-1.1.0.tar.gz", sha256: SUM, api: 2, min_versions: { notes: "0.8.0" }, below_versions: { notes: "2.0.0" } }]);
  assert.deepEqual(a.screenshots, [{ url: "https://example.com/notes.png", caption: "In Notes" }]);
  // Rivet Shell's list has one app, so its one version becomes that app's.
  const s = indexEntry("shell", shellRow());
  assert.deepEqual([s.list, s.apps, s.official, s.requires], ["shell", ["shell"], true, { program: "rivet-notes", name: "Rivet Notes" }]);
  assert.deepEqual(s.releases[0], { version: "1.1", download: "https://example.com/weather-1.1.tar.gz", sha256: SUM, api: 1, min_versions: { shell: "0.7.0" }, below_versions: { shell: "1.0.0" } });
  assert.deepEqual(s.releases[1], { version: "1.0", download: "https://example.com/weather-1.0.tar.gz", sha256: SUM, api: 1 });
});

test("the index holds both lists in order of name, and their revocations", () => {
  const index = buildIndex({
    apps: { list: { plugins: [appsRow(), appsRow({ id: "weather", name: "weather", apps: ["files"], author: "Someone Else" })] }, revoked: [{ id: "case", versions: ["1.0.0"], reason: "It sent the note somewhere." }] },
    shell: { list: { plugins: [shellRow()] }, revoked: [{ id: "weather", reason: "It did more than it said." }] },
  });
  assert.equal(index.format, INDEX_FORMAT);
  assert.deepEqual(index.plugins.map((p) => `${p.list}/${p.id}`), ["apps/case", "apps/weather", "shell/weather"]);
  assert.deepEqual(index.revoked, [
    { list: "apps", id: "case", versions: ["1.0.0"], reason: "It sent the note somewhere." },
    { list: "shell", id: "weather", versions: [], reason: "It did more than it said." },
  ]);
  // The same id in both lists is one plugin: the same author and license.
  assert.deepEqual(indexProblems(index), []);
  const other = buildIndex({ apps: { list: { plugins: [appsRow({ id: "weather" })] } }, shell: { list: { plugins: [shellRow()] } } });
  assert.ok(indexProblems(other).some((p) => p.includes("different author")));
});

test("a listing's permissions are the apps' or Rivet Shell's", () => {
  for (const p of ["read", "write", "network", ...SHELL_PERMISSIONS]) assert.ok(PERMISSIONS.includes(p), p);
  assert.deepEqual(checkList({ plugins: [shellRow({ permissions: ["apps", "launch", "power"] })] }), []);
  assert.ok(checkList({ plugins: [shellRow({ permissions: ["teleport"] })] }).length);
});

test("index.json is what the lists here make", () => {
  const read = (rel) => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), "utf8"));
  const index = buildIndex({
    apps: { list: read("apps/registry.json"), revoked: read("apps/revoked.json").revoked },
    shell: { list: read("shell/registry.json"), revoked: read("shell/revoked.json").revoked },
  });
  assert.deepEqual(read("index.json"), index);
  assert.ok(index.plugins.some((p) => p.apps.includes("shell")) && index.plugins.some((p) => p.apps.includes("notes")));
});
