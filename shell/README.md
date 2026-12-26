# Rivet Shell plugins

`registry.json` is the list Rivet Shell shows in Settings, Plugins, Get Plugins, and in
`rivet-shell plugin available`. The website's [Plugins page](https://rivetsoft.org/plugins/)
reads it too.

Every version of every plugin here is pinned: the list names its download and the download's
SHA-256, and the shell installs nothing from it but those. Rivetsoft reviews and approves each new plugin and
each update before it's added. How to write a plugin is in
[Plugins and hooks](https://rivetsoft.org/docs/shell/plugins/). Disk Space, which comes with the
shell, and 1Password, listed here, are small ones to copy:
[disk](https://github.com/rivetsoft/apps/tree/main/apps/rivet-shell/data/plugins/disk) and
[1password](plugins/1password).

## 1. A release

Publish the plugin as a `.tar.gz` at an `https` address that won't change, such as a file on
your repository's GitHub release. It holds the plugin's folder (or its files at the top), with
`plugin.conf` in it, and is at most 32 MB. Links inside it may only point inside the plugin's own
folder. Its checksum is what `sha256sum` prints:

```sh
tar -czf weather-1.0.tar.gz weather/
sha256sum weather-1.0.tar.gz
```

## 2. A listing

Add your plugin to `registry.json` in a pull request:

```json
{
  "id": "weather",
  "name": "Weather",
  "description": "Today's forecast on the panel, and the week in its menu.",
  "author": "Your Name",
  "homepage": "https://github.com/you/rivet-weather",
  "license": "MIT",
  "cover": "https://github.com/you/rivet-weather/raw/main/cover.png",
  "releases": [
    {
      "version": "1.0",
      "download": "https://github.com/you/rivet-weather/releases/download/v1.0/weather-1.0.tar.gz",
      "sha256": "the archive's SHA-256, as sha256sum prints it"
    }
  ]
}
```

- `id`: the folder the plugin is installed as. Small letters, digits, `-` and `_`, at most 40,
  starting with a letter or digit. It can't be the id of a plugin that comes with the shell, or
  one already in the list.
- `name` and `description`: what Get Plugins shows. The description is one sentence saying
  what the plugin does.
- `author`: you, or your project.
- `homepage`: an `https` address where the plugin's source can be read.
- `license`: an open-source license, as its [SPDX id](https://spdx.org/licenses/) (`MIT`,
  `GPL-3.0-or-later`, `MIT OR Apache-2.0`). The check lists the ones it takes.
- `cover`: the picture Get Plugins, Rivet Manager and the
  [Marketplace](https://rivetsoft.org/plugins/) show for the plugin: a PNG or WebP of exactly
  1280×720 pixels, at most 1 MiB, at an `https` address that won't change. The check looks at its
  size, type and bytes, and nothing else, so it can look however you like (see [Covers](../README.md#covers)).
- `requires` (optional): the app the plugin needs, when it's an app's plugin, as
  `{ "program": "rivet-ftp", "name": "Rivet FTP" }`. Rivet Shell 0.7 and later offer the plugin in
  Get Plugins only where that program is installed, and never run it without that program.
  Put the same in its `plugin.conf`: `requires=rivet-ftp|Rivet FTP`.
- `releases`: the versions, newest first. Each has:
  - `version`: the same text as `version=` in the archive's `plugin.conf`, at most 40
    characters.
  - `download`: the archive's `https` address.
  - `sha256`: its checksum. The shell refuses a download that doesn't match it.
  - `min_version` (optional): the oldest Rivet Shell it runs on, such as `"0.7.0"`. A shell
    older than that installs the newest release it can run instead.

All of these are required except `requires` and `min_version`. A listing may also have what a
marketplace shows, each optional and each the same as its newest release's `plugin.conf` says:
`publisher`, `repository`, `icon`, `screenshots`, `categories`, `tags` and `permissions`, as in
[the apps' list](../apps/README.md#2-a-listing), with `permissions` some of what a plugin may ask
the shell for (`apps`, `launch`, `pins`, `recent`, `user`, `power`, `keys`); and each release `api`, `signature`, and
`below_version`, the first Rivet Shell it doesn't run on (with `min_version`, the same range as
`app.shell=>=0.7.0, <1.0.0` in its `plugin.conf`). Rivet Shell 0.7 and later skip the fields they
don't read. A listing has nothing else.

## Official plugins

Rivet's own plugins (1Password, and the app plugins for Bookmarks, Calendar, Color, Contacts, Edit,
FTP, Mail, Notes and Recap) came with Rivet Shell up to 0.6 and are listed here from 0.7. Each one's
source is `plugins/ID`, its homepage that folder, its cover `covers/ID.png`, and each release an archive in `releases/`,
made with `rivet plugin pack` and never changed once it's on main:

```sh
cd shell/releases
rivet plugin pack ../plugins/notes --min-version 0.7.0 \
  --download https://raw.githubusercontent.com/rivetsoft/plugins/main/shell/releases/notes-1.2.tar.gz
```

The check holds them to that: the newest release must hold exactly the folder's files, its
`plugin.conf` must give the listing's version, name, description and `requires`, and every archive
in `releases/` must be a listed release. A listing whose homepage is its folder here is shown as
Official in Get Plugins and on the website. When Rivet Shell 0.7 first starts, it installs from this
list each official plugin a person had turned on, and keeps using the copy the older shell left until
that install succeeds.

## Updating

Publish the new archive, then open a pull request that adds its release at the top of your
listing's `releases`. Once it's approved and merged, people who have the plugin see Update in
Settings. Leave the older releases in the list: shells too old for the new one keep installing
the newest one they can run.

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

## Revoked plugins

`revoked.json` lists plugins that must stop running, with why:

```json
{
  "revoked": [
    { "id": "weather", "versions": ["1.0"], "reason": "It sent your location to an address it didn't name." }
  ]
}
```

Leave `versions` out to revoke every version. Rivet Shell 0.7 and later check this file shortly after starting and every six hours. A
revoked version is never offered, and where it's installed the shell turns it off, keeps it off
and shows the reason in Settings. Rivetsoft adds an entry when a release does something the
review would have refused; an author can ask for one too.

## The check

Every pull request, every change to main, and once a week, `scripts/check-shell.mjs` checks
each listing as Rivet Shell reads it, then fetches every release's download: the checksum must
match, the archive must hold a `plugin.conf` with an `exec=` line, and its `version=` must be the
release's. On a pull request, the job's summary lists what it adds. A listing that fails the
weekly check is fixed by its author or taken out of the list.

## Older shells

Rivet Shell 0.6.0 and earlier read an older form of the list, in
[rivetsoft/apps](https://github.com/rivetsoft/apps/blob/main/plugins/registry.json), whose
releases come from a release file. `v1/` is made from `registry.json` for them: for each
listing, the newest release that isn't revoked and runs on 0.6.0, pinned in a release file here.
Those shells don't read `revoked.json`: a revoked version just stops being offered to them.
Don't edit it by hand; after changing the list or `revoked.json`, run:

```sh
node scripts/check-shell.mjs --write-v1
```

rivetsoft/apps' `plugins/registry.json` is a copy of `v1/registry.json`, and the weekly check
says when the two differ.
