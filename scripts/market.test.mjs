// node --test scripts/market.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAppsList } from "./lib/apps.mjs";
import { checkList } from "./lib/shell.mjs";
import { marketConf, marketProblems, parseRange, semverOk } from "./lib/market.mjs";

const SUM = "a".repeat(64);
const market = {
  publisher: "rivetsoft",
  repository: "https://github.com/rivetsoft/plugins",
  icon: "https://example.com/case.svg",
  screenshots: [{ url: "https://example.com/notes.png", caption: "In Notes" }],
  categories: ["writing"],
  tags: ["text", "case"],
  permissions: ["read", "write"],
};
const appsListing = (over = {}) => ({
  id: "case",
  name: "Change Case",
  description: "Turns the selected text uppercase, lowercase or Title Case",
  author: "Someone",
  homepage: "https://example.com/case",
  license: "MIT",
  apps: ["notes", "edit"],
  ...market,
  releases: [{ version: "1.1.0", download: "https://example.com/case-1.1.0.tar.gz", sha256: SUM, api: 1, min_versions: { notes: "0.8.0" }, below_versions: { notes: "2.0.0" }, signature: "https://example.com/case-1.1.0.tar.gz.sig" }],
  ...over,
});

test("both lists take the marketplace fields", () => {
  assert.deepEqual(checkAppsList({ plugins: [appsListing()] }), []);
  const shell = { ...appsListing(), releases: [{ version: "1.1.0", download: "https://example.com/w.tar.gz", sha256: SUM, min_version: "0.7.0", below_version: "2.0", api: 1 }] };
  delete shell.apps;
  assert.deepEqual(checkList({ plugins: [shell] }), []);
});

test("what the marketplace fields can't be", () => {
  const bad = (over) => checkAppsList({ plugins: [appsListing(over)] }).join("\n");
  assert.match(bad({ publisher: "Rivet Soft" }), /publisher/);
  assert.match(bad({ repository: "http://example.com" }), /repository/);
  assert.match(bad({ icon: "https://example.com/icon.gif" }), /icon/);
  assert.match(bad({ screenshots: [{ url: "https://example.com/a.png", alt: "x" }] }), /screenshots/);
  assert.match(bad({ categories: ["games"] }), /categories/);
  assert.match(bad({ tags: ["Text"] }), /tags/);
  assert.match(bad({ tags: ["a", "b", "c", "d", "e", "f", "g", "h", "i"] }), /at most 8/);
  assert.match(bad({ permissions: ["root"] }), /permissions/);
  const rel = (over) => [{ version: "1.0.0", download: "https://example.com/c.tar.gz", sha256: SUM, ...over }];
  assert.match(bad({ releases: rel({ api: "1" }) }), /api/);
  assert.match(bad({ releases: rel({ signature: "https://example.com/c.tar.gz.asc" }) }), /signature/);
  assert.match(bad({ releases: rel({ below_versions: { files: "2.0" } }) }), /below_versions/);
});

test("versions and ranges", () => {
  for (const v of ["1", "1.0", "1.2.3", "1.0.0-alpha.1", "1.0.0+b7", "1.0.0-rc.1+b2"]) assert.ok(semverOk(v), v);
  for (const v of ["", "v1", "1.0.0.0", "01.2", "1.0-", "soon"]) assert.ok(!semverOk(v), v);
  assert.deepEqual(parseRange(">=0.8.0, <2.0.0"), { min: "0.8.0", below: "2.0.0" });
  assert.deepEqual(parseRange("*"), { min: "", below: "" });
  assert.equal(parseRange(">=2, <2"), null);
  assert.equal(parseRange("~1.0"), null);
});

test("a listing is held to its plugin.conf", () => {
  const conf = ["id=case", "name=Change Case", "version=1.1.0", "publisher=rivetsoft", "repository=https://github.com/rivetsoft/plugins", "icon=case.svg", "screenshot.notes=shots/notes.png|In Notes", "categories=writing", "tags=case,text", "permissions=read,write", "app.notes=>=0.8.0, <2.0.0"].join("\n");
  const row = appsListing();
  const opts = { newest: true, minKey: "min_versions", belowKey: "below_versions" };
  assert.deepEqual(marketProblems(row, row.releases[0], conf, opts), []);
  assert.match(marketProblems({ ...row, tags: ["text"] }, row.releases[0], conf, opts).join("\n"), /tags/);
  assert.match(marketProblems(row, { ...row.releases[0], below_versions: {} }, conf, opts).join("\n"), /app.notes/);
  assert.match(marketProblems(row, { ...row.releases[0], api: 2 }, conf, opts).join("\n"), /api/);
  assert.match(marketProblems({ ...row, id: "other" }, row.releases[0], conf, opts).join("\n"), /listed as other/);
  // An older release is held only to its own api and ranges.
  assert.deepEqual(marketProblems({ ...row, tags: ["text"] }, row.releases[0], conf, { ...opts, newest: false }), []);
  // A plugin.conf written before these keys, and a listing without them, agree.
  const plain = { ...appsListing(), releases: [{ version: "1.0", download: "https://example.com/c.tar.gz", sha256: SUM }] };
  for (const key of Object.keys(market)) delete plain[key];
  assert.deepEqual(marketProblems(plain, plain.releases[0], "name=Change Case\nversion=1.0\nprogram=./case.py", opts), []);
  assert.deepEqual(marketConf("app.notes=sometime\ncategories=games\nicon=../x.svg", "case").dropped.length, 3);
});

test("a Shell listing's range is its min_version and below_version", () => {
  const row = { id: "weather", releases: [{ version: "1.0.0", min_version: "0.7.0", below_version: "1.0.0" }] };
  const opts = { newest: true, minKey: "min_version", belowKey: "below_version", shellApp: "shell" };
  assert.deepEqual(marketProblems(row, row.releases[0], "version=1.0.0\nexec=./w.sh\napp.shell=>=0.7.0, <1.0.0\napp.notes=>=9", opts), []);
  assert.match(marketProblems(row, row.releases[0], "version=1.0.0\nexec=./w.sh\napp.shell=>=0.8.0", opts).join("\n"), /app.shell/);
});
