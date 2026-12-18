# Rivet plugins

The lists the Rivet apps read their plugins from, for plugins made by people who aren't us.
Submit yours here.

Each app that takes plugins gets a folder of its own. For now that's one:

| Folder | App | The list it reads |
| --- | --- | --- |
| [`shell/`](shell/) | [Rivet Shell](https://github.com/rivetsoft/apps/tree/main/apps/rivet-shell) | [`shell/registry.json`](shell/registry.json): Settings, Plugins, Get Plugins, `rivet-shell plugin available` and the [Plugins page](https://rivetsoft.org/plugins/) |

The plugins themselves live in their authors' own repositories. A list holds one listing per
plugin, pointing at where its source is and at a release file its author keeps up to date.

Plugins that come with an app stay in [rivetsoft/apps](https://github.com/rivetsoft/apps), beside
the app they ship with.

## Listing a plugin

1. Read the folder's README for your app: [Rivet Shell](shell/README.md).
2. Open a pull request that adds your listing to that folder's `registry.json`.
3. The check reads your listing, your release file and your download, with the same rules the app
   uses. Someone from Rivetsoft reviews the rest; [CONTRIBUTING.md](CONTRIBUTING.md) says what we
   look for.

## License

The lists and the scripts here are under the MIT license or the Apache License 2.0, at your
choice ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)), as Rivet's apps are. Each
plugin keeps its own license, in its own repository.
