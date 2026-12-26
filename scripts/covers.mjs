#!/usr/bin/env node
// Draws the covers of Rivet's official plugins from one template: the plugin's real screenshot in
// a card, its name, the app it's for and the Rivet mark, in the house colors, with each app's own
// accent, icon and pattern. Anyone may draw their plugin's cover with it too, with their own name
// where the Rivet mark goes; it isn't required of them.
//
//   node scripts/covers.mjs                 every official plugin, from scripts/covers/official.json
//   node scripts/covers.mjs notes case      just those
//   node scripts/covers.mjs --shot shot.png --name "My Plugin" --author "Your Name" --app notes --out cover.png
//
// --app takes the apps it's for, joined with commas (the first sets the look), and --crop X,Y,W,H
// the part of the screenshot to show.
//
// It writes SVG and turns it into PNG with rsvg-convert (librsvg), using the fonts in
// scripts/covers/fonts, so every machine draws the same picture.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COVER } from "./lib/market.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HERE = join(ROOT, "scripts", "covers");
const { width: W, height: H } = COVER;

const INK = "#24121b";
const PAPER = "#e9dee5";
const PAPER_WHITE = "#fffafc";

// One variant per app: its name, its accent (from the brand palette), a lighter ground, and the
// pattern laid over the ground.
export const APPS = {
  shell: { name: "Rivet Shell", accent: "#3ecf9a", ground: "#d9efe4", pattern: "panel" },
  notes: { name: "Rivet Notes", accent: "#fff270", ground: "#f6efc8", pattern: "ruled" },
  edit: { name: "Rivet Edit", accent: "#0084b8", ground: "#d3e6ef", pattern: "code" },
  files: { name: "Rivet Files", accent: "#d53f8c", ground: "#f1d6e3", pattern: "folders" },
  softcore: { name: "Softcore", accent: "#40a3ca", ground: "#dcdbe8", pattern: "columns" },
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dataUri = (file) => {
  const bytes = readFileSync(file);
  const type = file.endsWith(".svg") ? "image/svg+xml" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".jpg") || file.endsWith(".jpeg") ? "image/jpeg" : "image/png";
  return "data:" + type + ";base64," + bytes.toString("base64");
};

/** A PNG's or JPEG's size, read from its header. */
export function imageSize(bytes) {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      const marker = bytes[i + 1];
      const len = bytes.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  throw new Error("not a PNG or JPEG");
}

/** Splits a name into lines of at most about max characters. */
function lines(text, max) {
  const out = [];
  for (const word of text.split(/\s+/)) {
    const last = out.at(-1);
    if (last !== undefined && (last + " " + word).length <= max) out[out.length - 1] = last + " " + word;
    else out.push(word);
  }
  return out;
}

function pattern(kind, color) {
  const o = 'stroke="' + color + '" stroke-opacity="0.14"';
  switch (kind) {
    case "ruled":
      return '<pattern id="pat" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M0 39.5H40" ' + o + ' stroke-width="2"/></pattern>';
    case "code":
      return '<pattern id="pat" width="44" height="44" patternUnits="userSpaceOnUse"><circle cx="22" cy="22" r="2.4" fill="' + color + '" fill-opacity="0.22"/></pattern>';
    case "panel":
      return '<pattern id="pat" width="64" height="64" patternUnits="userSpaceOnUse"><rect x="4" y="22" width="56" height="20" rx="10" fill="none" ' + o + ' stroke-width="2"/></pattern>';
    case "folders":
      return '<pattern id="pat" width="72" height="60" patternUnits="userSpaceOnUse"><path d="M12 22h16l5 6h27v20H12z" fill="none" ' + o + ' stroke-width="2" stroke-linejoin="round"/></pattern>';
    default:
      return '<pattern id="pat" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M6 0V56M50 0V56" ' + o + ' stroke-width="2"/></pattern>';
  }
}

/** The cover as SVG. shot: the screenshot's file; crop: the part of it to show ({ x, y, w, h },
 * else all of it); name: the plugin's name; apps: keys of APPS, the first one setting the look. */
export function coverSvg({ shot, crop, name, apps, author = null }) {
  const app = apps[0];
  const v = APPS[app];
  for (const a of apps) if (!APPS[a]) throw new Error("no app " + a + " (one of " + Object.keys(APPS).join(", ") + ")");
  const full = imageSize(readFileSync(shot));
  const cut = crop ?? { x: 0, y: 0, w: full.width, h: full.height };
  const size = { width: cut.w, height: cut.h };
  // The card: the screenshot fitted into the right side, never scaled up past 1.5 times.
  const box = { x: 560, y: 64, w: 656, h: 560 };
  const k = Math.min(box.w / size.width, box.h / size.height, 1.5);
  const w = Math.round(size.width * k), h = Math.round(size.height * k);
  const x = Math.round(box.x + (box.w - w) / 2), y = Math.round(box.y + (box.h - h) / 2);
  // The name, wrapped and sized to stay in the left column (Space Grotesk Bold is about 0.6 em a letter).
  const title = lines(name, 10).slice(0, 3);
  const fs = Math.min(84, Math.floor(460 / (0.6 * Math.max(...title.map((t) => t.length)))), title.length > 2 ? 64 : 84);
  const titleTop = (apps.length > 1 ? 360 : 400) - (title.length - 1) * fs * 1.02;
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">' +
    "<defs>" + pattern(v.pattern, INK) + '<clipPath id="shot"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="12"/></clipPath></defs>' +
    '<rect width="' + W + '" height="' + H + '" fill="' + v.ground + '"/>' +
    '<rect width="' + W + '" height="' + H + '" fill="url(#pat)"/>' +
    // The app's band down the left edge and its icon, large and faint, behind the card.
    '<rect width="20" height="' + H + '" fill="' + v.accent + '"/><rect x="20" width="4" height="' + H + '" fill="' + INK + '"/>' +
    '<image x="900" y="300" width="460" height="460" opacity="0.18" transform="rotate(-12 1130 530)" href="' + dataUri(join(HERE, "apps", app + ".svg")) + '"/>' +
    // Who made it: the Rivet mark on an official plugin, else its author's name.
    (author === null
      ? '<image x="64" y="56" width="64" height="64" href="' + dataUri(join(HERE, "rivet-mark.svg")) + '"/>' +
        '<text x="144" y="84" font-family="Space Mono" font-weight="700" font-size="22" fill="' + INK + '">Rivetsoft</text>' +
        '<text x="144" y="112" font-family="Space Mono" font-size="20" fill="' + INK + '" fill-opacity="0.75">Official plugin</text>'
      : '<text x="64" y="84" font-family="Space Mono" font-weight="700" font-size="22" fill="' + INK + '">' + esc(author.slice(0, 32)) + "</text>" +
        '<text x="64" y="112" font-family="Space Mono" font-size="20" fill="' + INK + '" fill-opacity="0.75">Plugin</text>') +
    // The name.
    title.map((t, i) => '<text x="64" y="' + Math.round(titleTop + i * fs * 1.02) + '" font-family="Space Grotesk" font-weight="700" font-size="' + fs + '" letter-spacing="-1" fill="' + INK + '">' + esc(t) + "</text>").join("") +
    // The apps it's for: each one's icon on a chip in its accent.
    apps.slice(0, 2).map((a, i) => chip(a, 64, (apps.length > 1 ? 410 : 452) + i * 92)).join("") +
    // The screenshot, on a card with the site's hard shadow.
    '<rect x="' + (x + 12) + '" y="' + (y + 12) + '" width="' + w + '" height="' + h + '" rx="14" fill="' + INK + '"/>' +
    '<rect x="' + (x - 2) + '" y="' + (y - 2) + '" width="' + (w + 4) + '" height="' + (h + 4) + '" rx="14" fill="' + PAPER_WHITE + '"/>' +
    '<g clip-path="url(#shot)"><svg x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" viewBox="' + [cut.x, cut.y, cut.w, cut.h].join(" ") + '" preserveAspectRatio="none"><image width="' + full.width + '" height="' + full.height + '" href="' + dataUri(shot) + '"/></svg></g>' +
    '<rect x="' + (x - 2) + '" y="' + (y - 2) + '" width="' + (w + 4) + '" height="' + (h + 4) + '" rx="14" fill="none" stroke="' + INK + '" stroke-width="4"/>' +
    "</svg>";
}

function chip(app, x, y) {
  const v = APPS[app];
  const w = 98 + v.name.length * 15;
  return '<g transform="translate(' + x + " " + y + ')"><rect x="6" y="6" width="' + w + '" height="72" rx="14" fill="' + INK + '"/><rect width="' + w + '" height="72" rx="14" fill="' + v.accent + '" stroke="' + INK + '" stroke-width="4"/>' +
    '<image x="12" y="8" width="56" height="56" href="' + dataUri(join(HERE, "apps", app + ".svg")) + '"/>' +
    '<text x="80" y="46" font-family="Space Mono" font-weight="700" font-size="24" fill="' + INK + '">' + esc(v.name) + "</text></g>";
}

/** Draws a cover to a PNG file. */
export function drawCover(spec, out) {
  const dir = mkdtempSync(join(tmpdir(), "rivet-cover-"));
  try {
    const conf = '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>' + join(HERE, "fonts") + "</dir><cachedir>" + join(dir, "cache") + "</cachedir></fontconfig>";
    writeFileSync(join(dir, "fonts.conf"), conf);
    writeFileSync(join(dir, "cover.svg"), coverSvg(spec));
    mkdirSync(dirname(resolve(out)), { recursive: true });
    execFileSync("rsvg-convert", ["-w", String(W), "-h", String(H), "-o", out, join(dir, "cover.svg")], { env: { ...process.env, FONTCONFIG_FILE: join(dir, "fonts.conf") } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main(argv) {
  const flag = (name) => {
    const i = argv.indexOf("--" + name);
    return i >= 0 ? argv.splice(i, 2)[1] : undefined;
  };
  const shot = flag("shot");
  if (shot) {
    const spec = { shot, name: flag("name"), author: flag("author"), apps: (flag("app") ?? "").split(",").filter(Boolean) };
    const crop = flag("crop")?.split(",").map(Number);
    if (crop) spec.crop = { x: crop[0], y: crop[1], w: crop[2], h: crop[3] };
    const out = flag("out") ?? "cover.png";
    if (!spec.name || !spec.author || !spec.apps.length) throw new Error("--shot needs --name, --author and --app");
    drawCover(spec, out);
    console.log(out);
    return;
  }
  const official = JSON.parse(readFileSync(join(HERE, "official.json"), "utf8"));
  const want = argv.filter((a) => !a.startsWith("--"));
  for (const p of official.plugins) {
    if (want.length && !want.includes(p.id)) continue;
    const registry = JSON.parse(readFileSync(join(ROOT, p.list, "registry.json"), "utf8"));
    const listing = registry.plugins.find((l) => l.id === p.id);
    if (!listing) throw new Error(p.list + "/registry.json has no " + p.id);
    const out = join(ROOT, p.list, "covers", p.id + ".png");
    drawCover({ shot: join(ROOT, p.shot), crop: p.crop, name: listing.name, apps: p.apps }, out);
    console.log(out.slice(ROOT.length + 1));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
