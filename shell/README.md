# Rivet Shell plugins

`registry.json` is the list Rivet Shell shows in Settings, Plugins, Get Plugins, and in
`rivet-shell plugin available`. The website's [Plugins page](https://rivetsoft.org/plugins/)
reads it too.

A plugin is listed once. After that, its author publishes updates themselves, by changing the
release file the listing points to, and the list doesn't change. How to write a plugin is in
[Plugins and hooks](https://rivetsoft.org/docs/shell/plugins/). Disk Space and 1Password,
which come with the shell, are small ones to copy:
[disk](https://github.com/rivetsoft/apps/tree/main/apps/rivet-shell/data/plugins/disk) and
[1password](https://github.com/rivetsoft/apps/tree/main/apps/rivet-shell/data/plugins/1password).

## 1. A release file

A small JSON file at an `https` address that doesn't change, such as `release.json` on your
repository's main branch. It names the current version:

```json
{
  "version": "1.0",
  "download": "https://github.com/you/rivet-weather/releases/download/v1.0/weather-1.0.tar.gz",
  "sha256": "the archive's SHA-256, as sha256sum prints it"
}
```

- `version`: the same text as `version=` in the plugin's `plugin.conf`, at most 40 characters.
  The shell offers an update when the two differ.
- `download`: an `https` address of a `.tar.gz` of at most 32 MB, holding the plugin's folder
  (or its files at the top), with `plugin.conf` in it. Links inside it may only point inside the
  plugin's own folder.
- `sha256`: the archive's checksum. The shell refuses a download that doesn't match it.

## 2. A listing

Add your plugin to `registry.json` in a pull request:

```json
{
  "id": "weather",
  "name": "Weather",
  "description": "Today's forecast on the panel, and the week in its menu.",
  "author": "Your Name",
  "homepage": "https://github.com/you/rivet-weather",
  "release": "https://raw.githubusercontent.com/you/rivet-weather/main/release.json"
}
```

- `id`: the folder the plugin is installed as. Small letters, digits, `-` and `_`, at most 40,
  starting with a letter or digit. It can't be the id of a plugin that comes with the shell, or
  one already in the list.
- `name` and `description`: what Get Plugins shows. The description is one sentence saying
  what the plugin does.
- `author`: you, or your project.
- `homepage`: an `https` address where the plugin's source can be read.
- `release`: your release file's `https` address.

All six are required, and a listing has nothing else.

## Trying it first

Point the shell at a list of your own. A list read from a file may name files on your computer
with `file://`:

```sh
RIVET_SHELL_REGISTRY=./my-registry.json rivet-shell plugin install weather
```

From a checkout of this repository, the check the pull request runs works on that list too:

```sh
node scripts/check-shell.mjs --local ./my-registry.json
```

## Updating

Publish the new archive and change your release file. People who have the plugin see Update in
Settings. Nobody at Rivetsoft reads an update before it reaches people, which is why third-party
plugins carry a warning in the shell and stay off until they're turned on.

## The check

Every pull request, every change to main, and once a week, `scripts/check-shell.mjs` checks
each listing as Rivet Shell reads it, then fetches its release file and download: the checksum
must match, the archive must hold a `plugin.conf` with an `exec=` line, and its `version=`
must be the release file's. A listing that fails the weekly check is fixed by its author or taken
out of the list.

Rivet Shell 0.6.0 and earlier read an older copy of the list, in rivetsoft/apps, that no longer
changes. Plugins listed here show in the versions after it.
