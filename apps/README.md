# Plugins for the Rivet apps

`registry.json` is the list of plugins for the Rivet apps: Rivet Notes, Rivet Edit and Rivet
Files, and cursor themes for Softcore. Get Plugins in each app's Preferences, Rivet Manager's
Plugins view and `rivetctl plugin` install from it, and one install reaches every app the plugin
adds to. Rivet Shell's plugins have [a list of their own](../shell/README.md).

How to write a plugin is in
[docs/extensions.md](https://github.com/rivetsoft/apps/blob/main/docs/extensions.md). The plugins
that come with the apps are small ones to copy:
[Readability](https://github.com/rivetsoft/apps/tree/main/apps/rivet-notes/data/plugins/readability)
for Notes,
[Formatters](https://github.com/rivetsoft/apps/tree/main/apps/rivet-edit/data/plugins/formatters)
for Edit,
[Checksums](https://github.com/rivetsoft/apps/tree/main/apps/rivet-files/data/plugins/checksums)
for Files, and [Change Case](plugins/case), listed here, for Notes and Edit.

Every version of every plugin here is pinned: the list names its download and the download's
SHA-256, and the apps install nothing from it but those. Rivetsoft reviews and approves each new
plugin and each update before it's added.

## 1. A release

Publish the plugin as a `.tar.gz` at an `https` address that won't change, such as a file on
your repository's GitHub release. It holds the plugin's folder (or its files at the top), with
`plugin.conf` in it, and is at most 32 MB. Links inside it may only point inside the plugin's own
folder. Its checksum is what `sha256sum` prints:

```sh
tar -czf case-1.0.tar.gz case/
sha256sum case-1.0.tar.gz
```

Or let `rivet plugin pack case` make it, the same bytes every time, with its checksum beside it in
`case-1.0.tar.gz.sha256`.

## 2. A listing

Add your plugin to `registry.json` in a pull request:

```json
{
  "id": "case",
  "name": "Change Case",
  "description": "Turns the selected text uppercase, lowercase or Title Case",
  "author": "Your Name",
  "homepage": "https://github.com/you/rivet-case",
  "license": "MIT",
  "cover": "https://github.com/you/rivet-case/raw/main/cover.png",
  "apps": ["notes", "edit"],
  "releases": [
    {
      "version": "1.0",
      "download": "https://github.com/you/rivet-case/releases/download/v1.0/case-1.0.tar.gz",
      "sha256": "the archive's SHA-256, as sha256sum prints it"
    }
  ]
}
```

- `id`: the folder the plugin is installed as. Lowercase letters, digits, `-` and `_`, at most 40 characters,
  starting with a letter or digit. It can't be the id of a plugin that comes with an app
  (`readability`, `formatters`, `checksums`), or one already in the list.
- `name` and `description`: what Rivet Manager shows. The description says in one line what the
  plugin does.
- `author`, `homepage`, `license` and `cover`: as in [Rivet Shell's list](../shell/README.md#2-a-listing).
- `apps`: the apps it adds to, as its `plugin.conf` names them: `notes`, `edit`, `files`, and
  `softcore` for a cursor theme (`cursor.ID=softcore|Name|FOLDER`). It must be exactly the apps
  its `plugin.conf` adds to.
- `requires` (optional): a program it needs, as `{ "program": "python3", "name": "Python 3" }`,
  the same as `requires=python3|Python 3` in its `plugin.conf`.
- `releases`: the versions, newest first. Each has:
  - `version`: the same text as `version=` in the archive's `plugin.conf`.
  - `download`: the archive's `https` address.
  - `sha256`: its checksum. The apps refuse a download that doesn't match it.
  - `min_versions` (optional): the oldest version of each app it runs on, such as
    `{ "notes": "0.8.0" }`. Where an app is older, the newest release it can run is installed
    instead.

A listing may also have what a marketplace shows before anything is installed, each optional and
each the same as its newest release's `plugin.conf` says
([The manifest](https://github.com/rivetsoft/apps/blob/main/docs/extensions.md#the-manifest-pluginconf)):

- `publisher`: who publishes it, as an id (`publisher=`), such as `"rivetsoft"`.
- `repository`: where its source is, an `https` address (`repository=`).
- `icon`: its `icon=` at an `https` address, an `.svg` or `.png`.
- `screenshots`: its `screenshot.ID=` pictures, as `[{ "url": "https://….png", "caption": "In Notes" }]`.
- `categories`: some of `writing`, `code`, `files`, `appearance`, `productivity`, `integrations`,
  `utilities` (`categories=`).
- `tags`: up to 8 words in small letters (`tags=`).
- `permissions`: what it may see and change, shown before it's installed (`permissions=`), such as
  `["read", "write"]`: some of `read`, `write` and `network`. A plugin that's for Rivet Shell too
  may name the shell's (`apps`, `launch`, `pins`, `recent`, `user`, `power`, `keys`).

and each release may have:

- `api`: the plugin API its `plugin.conf` asks for (`api=`); 1 when left out.
- `below_versions`: the first version of each app it doesn't run on, such as `{ "notes": "2.0.0" }`.
  With `min_versions`, it's the same range as `app.notes=>=0.8.0, <2.0.0` in its `plugin.conf`, and
  must be when the `plugin.conf` names one.
- `signature`: the `https` address of the archive's detached signature (`ID-VERSION.tar.gz.sig`),
  for when releases are signed. Nothing checks it yet.

Every line of its `plugin.conf` must be one the apps use: a line they'd leave out (a command with
no title, a formatter without `permissions=read,write`) fails the check, which says why.

## Official plugins

Rivetsoft's own plugins for the apps are here too. Each one's source is `plugins/ID`, its homepage is that
folder, its cover `covers/ID.png`, and each release an archive in `releases/`, never changed once it's on main. The check
holds them to that: the newest release must hold exactly the folder's files, its `plugin.conf`
must give the listing's version, name, description and `requires`, and every archive in
`releases/` must be a listed release.

## Updating

Publish the new archive, then open a pull request that adds its release at the top of your
listing's `releases`. Leave the older releases in the list: apps too old for the new one keep
installing the newest one they can run.

## Trying it first

Point the apps at a list of your own. A list read from a file may name files on your computer
with `file://`:

```sh
RIVET_PLUGINS_REGISTRY=./my-registry.json rivetctl plugin install case
```

From a checkout of this repository, the check the pull request runs works on that list too:

```sh
node scripts/check-apps.mjs --local ./my-registry.json
```

## Revoked plugins

`revoked.json` lists plugins that must stop running, with why, in the same shape as
[Rivet Shell's](../shell/README.md#revoked-plugins). The apps read it when they look at the list.
A revoked version is never offered, and where it's installed the apps don't run it and say why on
their Plugins page.

## The check

Every pull request, every change to main, and once a week, `scripts/check-apps.mjs` checks each
listing as the apps read it, then fetches every release's download: the checksum must match, the
archive's `plugin.conf` must be one the apps can read in full and must add to exactly the listing's apps, and its
`version=` must be the release's. On a pull request, the job's summary lists what it adds.
