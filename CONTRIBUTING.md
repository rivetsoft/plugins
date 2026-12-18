# Contributing

This repository holds the lists the Rivet apps read their plugins from. Pull requests that add,
change or remove a listing are welcome. For a bug in an app, or a change to how plugins work,
open an issue on [rivetsoft/apps](https://github.com/rivetsoft/apps/issues) instead.

## Adding a listing

1. Follow the README in the app's folder: [Rivet Shell](shell/README.md).
2. One plugin per pull request, so each is reviewed on its own.
3. Fill in the pull request template. The check has to pass before anyone reviews it.

## What we review

A listing says who a plugin is by and where its source is. It doesn't say anyone at Rivetsoft read
every version, so we look at the first one, and at the author:

- The source is readable at the homepage, and the download is built from it.
- The plugin does what its description says, and nothing it doesn't say: no hidden network
  calls, nothing sent anywhere the person didn't ask for, nothing installed outside the plugin's
  own folder.
- It doesn't pose as Rivet, or as an app or service it isn't made by. A plugin for someone
  else's service says it isn't theirs, as `# 1Password for Rivet Shell. Not made by 1Password.`
  does in the 1Password plugin.
- Its name and description are plain and true, in the words the shell uses elsewhere.

## Changing or removing a listing

- Its author changes the listing (a new homepage, a new release address) with a pull request
  from the same GitHub account that added it, or one we can tell is theirs.
- An author can take their listing out at any time.
- We take a listing out when its release file or download stays broken, or when a release does
  something the review above would have refused. We say why in the pull request that removes it.

## Changes to the check

`scripts/check-shell.mjs` follows Rivet Shell's own rules (`apps/rivet-shell/src/plugin_store.rs`
in rivetsoft/apps) and the website's (`src/data/plugin-model.ts` in rivetsoft/rivetsoft.github.io).
When one of those changes, change the check with it.

## License

By contributing, you agree that your contribution is licensed under the MIT license or the
Apache License 2.0, at your choice, as the rest of this repository is. A listed plugin
keeps its own license.
