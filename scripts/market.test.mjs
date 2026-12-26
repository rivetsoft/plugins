// node --test scripts/market.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAppsList } from "./lib/apps.mjs";
import { checkList } from "./lib/shell.mjs";
import { COVER, coverProblems, imageInfo, marketConf, marketProblems, parseRange, semverOk } from "./lib/market.mjs";

const SUM = "a".repeat(64);
const market = {
  cover: "https://example.com/case.png",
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

/** A PNG's header, with its size. */
const png = (w, h, pad = 0) => {
  const b = Buffer.alloc(33 + pad);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};
/** A WebP's header (VP8X), with its size. */
const webp = (w, h) => {
  const b = Buffer.alloc(30);
  b.write("RIFF", 0, "latin1");
  b.writeUInt32LE(22, 4);
  b.write("WEBPVP8X", 8, "latin1");
  b.writeUIntLE(w - 1, 24, 3);
  b.writeUIntLE(h - 1, 27, 3);
  return b;
};

test("every listing has a cover, an https .png or .webp", () => {
  const bad = (over) => checkAppsList({ plugins: [appsListing(over)] }).join("\n");
  const none = appsListing();
  delete none.cover;
  assert.match(checkAppsList({ plugins: [none] }).join("\n"), /cover is required/);
  const shell = { ...none, releases: [{ version: "1.1.0", download: "https://example.com/w.tar.gz", sha256: SUM }] };
  delete shell.apps;
  assert.match(checkList({ plugins: [shell] }).join("\n"), /cover is required/);
  assert.match(bad({ cover: "http://example.com/c.png" }), /cover/);
  assert.match(bad({ cover: "https://example.com/c.jpg" }), /cover/);
  assert.match(bad({ cover: "" }), /cover/);
  assert.deepEqual(checkAppsList({ plugins: [appsListing({ cover: "https://example.com/c.webp" })] }), []);
  assert.match(bad({ cover: "file:///tmp/c.png" }), /cover/);
  assert.deepEqual(checkAppsList({ plugins: [appsListing({ cover: "file:///tmp/c.png" })] }, { local: true }), []);
});

test("a cover's file: only its size, its type and its bytes are checked", () => {
  assert.deepEqual(imageInfo(png(1280, 720)), { type: "png", width: 1280, height: 720 });
  assert.deepEqual(imageInfo(webp(1280, 720)), { type: "webp", width: 1280, height: 720 });
  assert.equal(imageInfo(Buffer.from("GIF89a and more bytes than that, really")), null);
  assert.deepEqual(coverProblems(png(COVER.width, COVER.height), "https://example.com/c.png"), []);
  assert.deepEqual(coverProblems(webp(COVER.width, COVER.height), "https://example.com/c.webp"), []);
  assert.match(coverProblems(png(1920, 1080), "https://example.com/c.png").join(), /1920×1080; it must be 1280×720/);
  assert.match(coverProblems(webp(1280, 720), "https://example.com/c.png").join(), /a WebP, but its address ends in \.png/);
  assert.match(coverProblems(Buffer.from("<svg></svg>, which is no picture we take"), "https://example.com/c.png").join(), /isn't a PNG or a WebP/);
  assert.match(coverProblems(png(1280, 720, COVER.maxBytes), "https://example.com/c.png").join(), /the limit is 1048576/);
});
