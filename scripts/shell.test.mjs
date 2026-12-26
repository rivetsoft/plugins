// node --test scripts/shell.test.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { OFFICIAL_HOME, checkArchive, checkList, checkRevoked, compareVersions, isOfficial, licenseOk, revoked, v1Files } from "./lib/shell.mjs";

const SUM = "a".repeat(64);
const listing = (over = {}) => ({
  id: "weather",
  name: "Weather",
  description: "Today's forecast on the panel.",
  author: "Someone",
  homepage: "https://example.com/weather",
  license: "MIT",
  cover: "https://example.com/weather.png",
  releases: [{ version: "1.1", download: "https://example.com/weather-1.1.tar.gz", sha256: SUM, min_version: "0.7.0" }, { version: "1.0", download: "https://example.com/weather-1.0.tar.gz", sha256: SUM }],
  ...over,
});

test("licenses", () => {
  assert.ok(licenseOk("MIT"));
  assert.ok(licenseOk("MIT OR Apache-2.0"));
  assert.ok(licenseOk("(MIT OR Apache-2.0) AND Zlib"));
  assert.ok(!licenseOk("Proprietary"));
  assert.ok(!licenseOk("MIT OR"));
  assert.ok(!licenseOk(""));
});

test("versions compare as dotted numbers", () => {
  assert.equal(compareVersions("0.7.0", "0.7"), 0);
  assert.equal(compareVersions("0.10.0", "0.9.9"), 1);
  assert.equal(compareVersions("0.6.0", "0.7.0"), -1);
});

test("a good list passes", () => {
  assert.deepEqual(checkList({ plugins: [listing()] }), []);
});

test("v1 listings and bad releases fail", () => {
  const v1 = listing({ release: "https://example.com/release.json" });
  delete v1.releases;
  const problems = checkList({ plugins: [v1] }).join("\n");
  assert.match(problems, /"release" is gone/);
  assert.match(problems, /releases is required/);
  assert.match(checkList({ plugins: [listing({ license: "Proprietary" })] }).join("\n"), /license must be/);
  assert.match(checkList({ plugins: [listing({ releases: [{ version: "1.0", download: "http://x", sha256: "nope" }] })] }).join("\n"), /https[\s\S]*sha256/);
  assert.match(checkList({ plugins: [listing({ releases: [{ version: "1.0", download: "https://x", sha256: SUM }, { version: "1.1", download: "https://x", sha256: SUM }] })] }).join("\n"), /newest first/);
  assert.match(checkList({ plugins: [listing({ releases: [{ version: "1.0", download: "https://x", sha256: SUM, min_version: "seven" }] })] }).join("\n"), /min_version/);
  assert.match(checkList({ plugins: [listing(), listing()] }).join("\n"), /listed twice/);
  assert.match(checkList({ plugins: [listing({ stars: 5 })] }).join("\n"), /unknown field "stars"/);
  assert.match(checkList({ plugins: [listing({ releases: [{ version: "1.0", download: "file:///tmp/x.tar.gz", sha256: SUM }] })] }).join("\n"), /https/);
  assert.deepEqual(checkList({ plugins: [listing({ releases: [{ version: "1.0", download: "file:///tmp/x.tar.gz", sha256: SUM }] })] }, { local: true }), []);
});

test("requires names the app a plugin needs", () => {
  assert.deepEqual(checkList({ plugins: [listing({ requires: { program: "rivet-ftp", name: "Rivet FTP" } })] }), []);
  assert.match(checkList({ plugins: [listing({ requires: "rivet-ftp" })] }).join("\n"), /requires is the app/);
  assert.match(checkList({ plugins: [listing({ requires: { program: "/usr/bin/rivet-ftp", name: "Rivet FTP" } })] }).join("\n"), /requires is the app/);
  assert.match(checkList({ plugins: [listing({ requires: { program: "rivet-ftp" } })] }).join("\n"), /requires is the app/);
});

test("an official listing's homepage is its own folder here", () => {
  assert.ok(isOfficial(listing({ id: "ftp", homepage: `${OFFICIAL_HOME}ftp` })));
  assert.ok(!isOfficial(listing({ id: "ftp", homepage: `${OFFICIAL_HOME}notes` })));
  assert.ok(!isOfficial(listing()));
});

test("revoked.json", () => {
  assert.deepEqual(checkRevoked({ revoked: [{ id: "weather", versions: ["1.0"], reason: "It sent your location somewhere." }] }), []);
  assert.match(checkRevoked({ revoked: [{ id: "weather" }] }).join("\n"), /reason is required/);
  assert.match(checkRevoked({ revoked: [{ id: "weather", versions: "1.0", reason: "x" }] }).join("\n"), /versions/);
  assert.ok(revoked([{ id: "weather" }], "weather", "9"));
  assert.ok(revoked([{ id: "weather", versions: [] }], "weather", "9"));
  assert.ok(revoked([{ id: "weather", versions: ["1.0"] }], "weather", "1.0"));
  assert.ok(!revoked([{ id: "weather", versions: ["1.0"] }], "weather", "1.1"));
});

test("v1 for older shells: newest release that runs on 0.6.0 and isn't revoked", () => {
  const files = v1Files({ plugins: [listing(), listing({ id: "gone", releases: [{ version: "2", download: "https://x", sha256: SUM, min_version: "0.7.0" }] })] }, []);
  const registry = JSON.parse(files["registry.json"]);
  assert.deepEqual(registry.plugins.map((p) => p.id), ["weather"]);
  assert.equal(registry.plugins[0].release, "https://raw.githubusercontent.com/rivetsoft/plugins/main/shell/v1/weather.json");
  assert.equal(JSON.parse(files["weather.json"]).version, "1.0");
  const none = v1Files({ plugins: [listing()] }, [{ id: "weather", versions: ["1.0"], reason: "x" }]);
  assert.deepEqual(JSON.parse(none["registry.json"]).plugins, []);
});

function pluginArchive(dir, version, extra = () => {}) {
  const src = join(dir, "src", "weather");
  mkdirSync(src, { recursive: true });
  writeFileSync(join(src, "plugin.conf"), `name=Weather\nexec=./weather.sh\nversion=${version}\n`);
  writeFileSync(join(src, "weather.sh"), "#!/bin/sh\necho sunny\n");
  extra(src);
  const out = join(dir, `weather-${version}.tar.gz`);
  execFileSync("tar", ["-czf", out, "-C", join(dir, "src"), "weather"]);
  return out;
}

test("archives: a plugin folder passes, a link outside fails", () => {
  const dir = mkdtempSync(join(tmpdir(), "rivet-plugin-test-"));
  try {
    assert.equal(checkArchive(readFileSync(pluginArchive(dir, "1.0"))).version, "1.0");
    rmSync(join(dir, "src"), { recursive: true });
    const bad = pluginArchive(dir, "1.1", (src) => execFileSync("ln", ["-s", "/etc/passwd", join(src, "leak")]));
    assert.throws(() => checkArchive(readFileSync(bad)), /outside/);
    // An official plugin's archive must be its folder here, file for file.
    rmSync(join(dir, "src"), { recursive: true });
    const same = pluginArchive(dir, "1.2");
    assert.equal(checkArchive(readFileSync(same), join(dir, "src", "weather")).version, "1.2");
    writeFileSync(join(dir, "src", "weather", "weather.sh"), "#!/bin/sh\necho rainy\n");
    assert.throws(() => checkArchive(readFileSync(same), join(dir, "src", "weather")), /weather\.sh/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A cover's header alone: a PNG of that size, which is all the check reads. */
const coverFile = (dir, name, w, h) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b, 0);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  writeFileSync(join(dir, name), b);
  return pathToFileURL(join(dir, name)).href;
};

test("the check, end to end on a local list", () => {
  const dir = mkdtempSync(join(tmpdir(), "rivet-plugin-test-"));
  try {
    const archive = pluginArchive(dir, "1.0");
    const sha256 = createHash("sha256").update(readFileSync(archive)).digest("hex");
    const cover = coverFile(dir, "cover.png", 1280, 720);
    const run = (version, sum, over = { cover }) => {
      writeFileSync(join(dir, "list.json"), JSON.stringify({ plugins: [listing({ releases: [{ version, download: pathToFileURL(archive).href, sha256: sum }], ...over })] }));
      return spawnSync(process.execPath, [new URL("./check-shell.mjs", import.meta.url).pathname, "--local", join(dir, "list.json")], { encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });
    };
    const good = run("1.0", sha256);
    assert.equal(good.status, 0, good.stderr);
    assert.match(good.stdout, /ok weather 1.0/);
    assert.match(run("1.0", SUM).stderr, /SHA-256/);
    assert.match(run("1.2", sha256).stderr, /version=1.0/);
    assert.match(run("1.0", sha256, { cover: coverFile(dir, "wide.png", 1920, 720) }).stderr, /1920×720/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
