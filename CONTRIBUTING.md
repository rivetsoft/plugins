# Contributing

This repository holds the lists the Rivet apps read their plugins from. Pull requests that add,
update or remove a listing are welcome. For a bug in an app, or a change to how plugins work,
open an issue on [rivetsoft/apps](https://github.com/rivetsoft/apps/issues) instead.

## Adding a plugin

1. Follow the README in your list's folder: [`apps/`](apps/README.md) for Rivet Notes, Edit and Files, [`shell/`](shell/README.md) for Rivet Shell.
2. One plugin per pull request, so each is reviewed on its own.
3. Run `node scripts/build-index.mjs` and commit `index.json` with your listing: it's the
   marketplace index, made from the lists.
4. Fill in the pull request template. The check has to pass before the review starts.

## Updating one

Add the new release at the top of your listing's `releases` and write `index.json` again
(`node scripts/build-index.mjs`), in a pull request from the same
GitHub account that added the listing (or one we can tell is theirs). Fill in the template's
update part: what changed since the last release, and what it reaches that it didn't before.

## How a pull request is reviewed

Plugins run as the person who installs them, with their files and their network, so every new
plugin and every update is reviewed by Rivetsoft and approved before it's merged. Nothing reaches
people until then. We read the source at the homepage, and for an update, what changed since the
release before it:

- The source is readable at the homepage, under the license the listing names, and the download
  is built from it.
- The license is an open-source one (the check lists the ones it takes).
- The plugin does what its description says, and nothing it doesn't say: no hidden network
  calls, nothing sent anywhere the person didn't ask for, nothing installed outside the plugin's
  own folder.
- It doesn't pose as Rivet, or as an app or service it isn't made by. A plugin for someone
  else's service says it isn't theirs, as `# 1Password for Rivet Shell. Not made by 1Password.`
  does in the 1Password plugin.
- Its name and description are plain and true, in the words the shell uses elsewhere.

The list shows no ratings or download counts.

## Removing or revoking

- An author can take their listing out at any time.
- We take a listing out when its download stays broken, and say why in the pull request.
- When a release does something the review would have refused, we add it to the app's
  `revoked.json` with the reason. The app then turns that version off wherever it's installed and
  shows the reason. We say why in the pull request.

## Changes to the check

`scripts/lib/shell.mjs` follows Rivet Shell's own rules (`apps/rivet-shell/src/plugin_store.rs`
in rivetsoft/apps) and the website's (`src/data/plugin-model.ts` in rivetsoft/rivetsoft.github.io).
When one of those changes, change the check with it, and its tests (`node --test scripts/shell.test.mjs`).
`scripts/lib/apps.mjs` follows the apps' (`crates/rivet-ext` in rivetsoft/apps), and
`scripts/lib/market.mjs`, the fields both lists share for a marketplace, follows `rivet-ext`'s manifest
and store; their tests are `scripts/apps.test.mjs` and `scripts/market.test.mjs`.
`scripts/lib/index.mjs` makes `index.json`, which `rivet-ext`'s store and the website's Marketplace
read; its test is `scripts/index.test.mjs`.

## License

By contributing, you agree that your contribution is licensed under the MIT license or the
Apache License 2.0, at your choice, as the rest of this repository is. A listed plugin
keeps its own license.
