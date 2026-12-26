<!-- Adding or updating a plugin? Fill in the part that fits and delete the other. For anything else, say what changes and why, and delete both. -->

## A new plugin

- App: Rivet Shell
- Id:
- Homepage:
- License:
- Cover: <!-- a 1280×720 PNG or WebP, at most 1 MiB -->

### What it does

<!-- A few sentences, and a screenshot of it on the panel or in the launcher if it shows there. -->

### What it reaches

<!-- Programs it runs, addresses it connects to, files it reads or writes outside its folder, the clipboard, secrets. "Nothing" is a fine answer. -->

## An update

- Id:
- From version: … to version: …
- What changed: <!-- a link to the diff between the two releases, and a sentence or two -->
- Anything it reaches now that it didn't before:

## Checklist

- [ ] I made this plugin, or I'm listing it for the people who did.
- [ ] Its source is readable at the homepage, under the license named, and the download is built from it.
- [ ] `node scripts/check-shell.mjs` passes, and I didn't edit `shell/v1/` by hand (`--write-v1` makes it).
- [ ] Its listing has a cover, a 1280×720 PNG or WebP of at most 1 MiB that shows the plugin.
- [ ] I ran `node scripts/build-index.mjs` and committed `index.json`.
- [ ] I installed this release from a list of my own (`RIVET_SHELL_REGISTRY=./my-registry.json rivet-shell plugin install ID`), turned it on and used it.
