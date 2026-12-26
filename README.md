# Rivet plugins

The lists the Rivet apps read their plugins from, and the source of Rivet's official plugins.
Submit yours here.

Each list gets a folder of its own:

| Folder | App | The list it reads |
| --- | --- | --- |
| [`apps/`](apps/) | Rivet Notes, Rivet Edit, Rivet Files and Softcore's cursor themes | [`apps/registry.json`](apps/registry.json): Get Plugins in each app's Preferences, Rivet Manager's Plugins view and `rivetctl plugin` |
| [`shell/`](shell/) | [Rivet Shell](https://github.com/rivetsoft/apps/tree/main/apps/rivet-shell) | [`shell/registry.json`](shell/registry.json): Settings, Plugins, Get Plugins, `rivet-shell plugin available` and the [Plugins page](https://rivetsoft.org/plugins/) |

[`index.json`](index.json) is the marketplace index: both lists in one file, each listing with the
apps it's for. It's made from the lists, never edited by hand ([The index](#the-index)).

Other people's plugins live in their authors' own repositories. A list holds one listing per
plugin: where its source is, its license, and each of its releases, pinned by checksum. The apps
install only the releases listed here, and Rivetsoft reviews and approves each one first.

Rivet's official plugins live here, in [`shell/plugins/`](shell/plugins/) and [`apps/plugins/`](apps/plugins/), with their archives in
[`shell/releases/`](shell/releases/) and [`apps/releases/`](apps/releases/), and are listed like any other. Disk Space, the example that
comes with Rivet Shell, stays in [rivetsoft/apps](https://github.com/rivetsoft/apps/tree/main/apps/rivet-shell/data/plugins/disk).

## Listing a plugin

1. Read the folder's README: [the apps](apps/README.md) or [Rivet Shell](shell/README.md).
2. Open a pull request that adds your listing to that folder's `registry.json`.
3. The check reads your listing and your download with the same rules the app uses. Then
   Rivetsoft reviews the plugin and approves it; [CONTRIBUTING.md](CONTRIBUTING.md) says what we
   look for.

An update is another pull request, adding the new release to your listing. It's reviewed the
same way.

## The index

`index.json` is every listing of both lists, for anything that shows plugins for more than one
app: Get Plugins in the apps, Rivet Manager, and the [Marketplace](https://rivetsoft.org/plugins/)
on the website, which filters it by app. It has:

- `format`: the index's own version, 1.
- `plugins`: each listing as its list has it, `cover` included, with `list` (`apps` or `shell`, the list to change
  it in), `apps` (the apps it's for: `notes`, `edit`, `files`, `softcore`, and `shell` for one from
  Rivet Shell's list) and `official`. Each release has its `version`, `download`, `sha256` and
  `api`, and `min_versions` and `below_versions` by app, so Rivet Shell's `min_version` is
  `{ "shell": "0.7.0" }` here.
- `revoked`: both lists' `revoked.json`, each entry with its `list`.

After changing a list or a `revoked.json`, write the index again and commit it with your change:

```sh
node scripts/build-index.mjs
```

The check fails a pull request whose `index.json` isn't what its lists make. The index isn't
signed: a release is held to the SHA-256 its listing pins, and every change to a list is reviewed
before it's merged. The lists stay as they are, so apps and shells that read them keep working.

## Covers

Every listing has a cover: the picture Get Plugins, Rivet Manager and the
[Marketplace](https://rivetsoft.org/plugins/) show for a plugin. It's a PNG or WebP of exactly
1280×720 pixels, at most 1 MiB, and that's all the check asks of it. Show your plugin doing its
thing, in whatever style suits it.

Rivet's official plugins all use one template, `scripts/covers.mjs`: the plugin's real screenshot
on a card beside its name, the apps it's for and the Rivet mark, in each app's own colors. Their
covers are `covers/ID.png` in each list's folder, drawn from the screenshots in
`scripts/covers/shots` (`scripts/covers/official.json` says how each was taken):

```sh
node scripts/covers.mjs            # every official cover
node scripts/covers.mjs notes      # just one
```

You're welcome to use it for yours. It puts your name where the Rivet mark goes:

```sh
node scripts/covers.mjs --shot shot.png --name "Word Count" --author "Your Name" --app edit --out cover.png
```

It needs Node and `rsvg-convert` (librsvg), and uses the fonts in `scripts/covers/fonts`, so it
draws the same picture everywhere.

## License

The lists and the scripts here are under the MIT license or the Apache License 2.0, at your
choice ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)), as Rivet's apps are. Each
plugin keeps its own license, in its own repository.
