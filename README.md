# Rivet plugins

The lists the Rivet apps read their plugins from, and the source of Rivet's official plugins.
Submit yours here.

Each list gets a folder of its own:

| Folder | App | The list it reads |
| --- | --- | --- |
| [`apps/`](apps/) | Rivet Notes, Rivet Edit and Rivet Files | [`apps/registry.json`](apps/registry.json): Rivet Manager's Plugins view and `rivetctl plugin` |
| [`shell/`](shell/) | [Rivet Shell](https://github.com/rivetsoft/apps/tree/main/apps/rivet-shell) | [`shell/registry.json`](shell/registry.json): Settings, Plugins, Get Plugins, `rivet-shell plugin available` and the [Plugins page](https://rivetsoft.org/plugins/) |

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

## License

The lists and the scripts here are under the MIT license or the Apache License 2.0, at your
choice ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)), as Rivet's apps are. Each
plugin keeps its own license, in its own repository.
