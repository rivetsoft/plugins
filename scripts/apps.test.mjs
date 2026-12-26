// node --test scripts/apps.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { appsConf, checkAppsList, confProblems } from "./lib/apps.mjs";

const SUM = "a".repeat(64);
const listing = (over = {}) => ({
  id: "case",
  name: "Change Case",
  description: "Turns the selected text uppercase, lowercase or Title Case",
  author: "Someone",
  homepage: "https://example.com/case",
  license: "MIT",
  apps: ["notes", "edit"],
  cover: "https://example.com/case.png",
  releases: [{ version: "1.1", download: "https://example.com/case-1.1.tar.gz", sha256: SUM, min_versions: { notes: "0.8.0" } }, { version: "1.0", download: "https://example.com/case-1.0.tar.gz", sha256: SUM }],
  ...over,
});

test("a good list passes", () => {
  assert.deepEqual(checkAppsList({ plugins: [listing()] }), []);
});

test("what a listing can't be", () => {
  const bad = (over) => checkAppsList({ plugins: [listing(over)] });
  assert.ok(bad({ apps: [] }).length);
  assert.ok(bad({ apps: ["shell"] }).length);
  assert.ok(bad({ apps: ["notes", "notes"] }).length);
  assert.ok(bad({ id: "readability" }).some((p) => p.includes("comes with an app")));
  assert.ok(bad({ releases: [{ version: "1.0", download: "https://example.com/x.zip", sha256: SUM }] }).length);
  assert.ok(bad({ releases: [{ version: "1.0", download: "https://example.com/x.tar.gz", sha256: SUM, min_versions: { files: "0.8" } }] }).some((p) => p.includes("min_versions")));
  assert.ok(bad({ releases: [{ version: "1.0", download: "https://example.com/x.tar.gz", sha256: SUM, min_version: "0.8" }] }).some((p) => p.includes("unknown field")));
  assert.ok(bad({ releases: [{ version: "1.0", download: "file:///tmp/x.tar.gz", sha256: SUM }] }).length);
  assert.deepEqual(checkAppsList({ plugins: [listing({ releases: [{ version: "1.0", download: "file:///tmp/x.tar.gz", sha256: SUM }] })] }, { local: true }), []);
});

test("a plugin.conf is read as the apps read it", () => {
  const conf = ["name=Case", "version=1", "program=./case.py", "permissions=read,write,teleport", "command.upper=notes,edit|Upper", "command.bad id=notes|X", "panel.p=notes|", "formatter.f=edit|rust|rustfmt", "template.t=notes|Meeting|../x.md", "action.a=files|Sum|*", "menu=Disk|x", "setting.s=text|Thing"].join("\n");
  const got = appsConf(conf);
  assert.deepEqual(got.apps, ["edit", "files", "notes"]);
  assert.equal(got.adds, 3);
  assert.deepEqual(got.dropped, ["permissions: teleport isn't a permission", "command.bad id: its id may hold only letters, digits, - and _", "panel.p: it has no title", "template.t: it needs a name and a file inside the plugin's folder"]);
  // A formatter needs both permissions, and a command a program to answer it.
  assert.ok(appsConf("formatter.f=edit|rust|rustfmt\npermissions=read").dropped.length === 1);
  assert.ok(appsConf("command.x=notes|X").dropped.length === 1);
  assert.equal(appsConf("formatter.f=edit|rust|rustfmt\npermissions=read,write").adds, 1);
});

test("API 2's keys, status items and events", () => {
  const conf = ["name=Goal", "version=0.1.0", "api=2", "program=./goal", "listen=open,change,teleport", "status.goal=notes|Word goal", "command.date=notes|Insert Date|Ctrl+Alt+D", "command.bad=notes|Bad|Super+D"].join("\n");
  const got = appsConf(conf);
  assert.equal(got.adds, 2);
  assert.deepEqual(got.dropped, ["listen: teleport isn't an event (open, save, change, focus, folder, close)", "command.bad: its keys aren't ones like Ctrl+Alt+D"]);
  const old = appsConf(conf.replace("api=2", "api=1"));
  assert.ok(old.dropped.some((d) => d.startsWith("status.goal")) && old.dropped.some((d) => d.startsWith("listen")));
  assert.deepEqual(confProblems(conf.replace(",teleport", "").replace("\ncommand.bad=notes|Bad|Super+D", ""), ["notes"]), []);
});

test("a cursor theme is a folder for Softcore, and runs nothing", () => {
  const conf = "name=Bubbly\nversion=1.0\ncursor.bubbly=softcore|Bubbly|cursors\ncursor.out=softcore|Out|../themes";
  const got = appsConf(conf);
  assert.deepEqual([got.apps, got.adds, got.dropped], [["softcore"], 1, ["cursor.out: it needs a name and a folder inside the plugin's folder"]]);
  assert.deepEqual(confProblems(conf.split("\n").slice(0, 3).join("\n"), ["softcore"]), []);
  // Rivet Shell's permissions are the shell's to read: the apps skip them.
  assert.deepEqual(appsConf("program=./x\npermissions=read,launch\ncommand.x=notes|X").dropped, []);
});

test("a plugin.conf must match its listing", () => {
  const conf = "name=Case\nversion=1\nprogram=./case.py\ncommand.upper=notes,edit|Upper";
  assert.deepEqual(confProblems(conf, ["notes", "edit"]), []);
  assert.ok(confProblems(conf, ["notes"]).some((p) => p.includes("adds to")));
  assert.ok(confProblems("name=Disk\nexec=./disk.sh", ["notes"]).some((p) => p.includes("adds nothing")));
  assert.ok(confProblems(conf + "\napi=3", ["notes", "edit"]).some((p) => p.includes("api=3")));
  assert.ok(confProblems(conf.replace("notes,edit", "notes,mail"), ["notes"]).some((p) => p.includes("mail")));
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

test("the check reads a list of an author's own, with its archive", () => {
  const dir = mkdtempSync(join(tmpdir(), "rivet-apps-check-"));
  try {
    mkdirSync(join(dir, "case"));
    writeFileSync(join(dir, "case/plugin.conf"), "name=Change Case\nversion=1.0\nprogram=./case.py\npermissions=read,write\ncommand.upper=notes,edit|Make Uppercase\n");
    writeFileSync(join(dir, "case/case.py"), "print()\n");
    const archive = join(dir, "case-1.0.tar.gz");
    execFileSync("tar", ["-czf", archive, "-C", dir, "case"]);
    const sha256 = createHash("sha256").update(readFileSync(archive)).digest("hex");
    const cover = coverFile(dir, "cover.png", 1280, 720);
    const run = (rel, over = { cover }) => {
      writeFileSync(join(dir, "registry.json"), JSON.stringify({ plugins: [listing({ releases: [rel], ...over })] }));
      return spawnSync(process.execPath, [new URL("./check-apps.mjs", import.meta.url).pathname, "--local", join(dir, "registry.json")], { encoding: "utf8" });
    };
    const good = run({ version: "1.0", download: pathToFileURL(archive).href, sha256 });
    assert.equal(good.status, 0, good.stderr);
    const wrong = run({ version: "1.0", download: pathToFileURL(archive).href, sha256: SUM });
    assert.notEqual(wrong.status, 0);
    assert.match(wrong.stderr, /SHA-256/);
    const later = run({ version: "1.1", download: pathToFileURL(archive).href, sha256 });
    assert.match(later.stderr, /version=1.0/);
    const small = run({ version: "1.0", download: pathToFileURL(archive).href, sha256 }, { cover: coverFile(dir, "small.png", 640, 360) });
    assert.match(small.stderr, /640×360; it must be 1280×720/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
