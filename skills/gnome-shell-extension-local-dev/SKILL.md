---
name: gnome-shell-extension-local-dev
description: "Build, symlink-install, debug, review and package a GNOME Shell extension on GNOME 45–51 (Wayland-safe, ESM). Use when creating or iterating on any gnome-shell extension, and before publishing one: it carries the EGO review rules and gjs.guide best practices, the lifecycle leaks and latched async state reviewers reject, and the zip shape extensions.gnome.org expects."
---

# GNOME Shell Extension Development & Review (GNOME 45–51)

## When to use

Creating, iterating on, reviewing or packaging a GNOME Shell extension. Two normative
sources, both enforced below:

- EGO review rules: <https://gjs.guide/extensions/review-guidelines/review-guidelines.html>
- gjs.guide best practices: <https://gjs.guide/extensions/review-guidelines/best-practices.html>
- GNOME HIG, for preferences and dialogs: <https://developer.gnome.org/hig/>

Core principle: **review checks lifecycle correctness and reviewability, not features.** A
feature-complete extension that leaks a source or latches its poller is rejected; a boring
one that cleans up is approved.

## The three general rules (everything else follows)

1. Nothing is created, connected or modified before `enable()` runs — the constructor and
   module top level hold static data only (no `St.Widget`, no `Gio.Settings`, no signals, no
   sources).
2. `enable()` creates objects, connects signals, adds main-loop sources.
3. `disable()` destroys, disconnects and removes all of it.

## Project structure (GNOME 50 verified)

```
<uuid>@<domain>/
  metadata.json          # uuid, name, shell-version[], version-name, url
  extension.js           # imports Extension from resource:///org/gnome/shell/extensions/extension.js
  prefs.js               # ExtensionPreferences from resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js
  helper.js              # no shell imports if also used by prefs; no gettext import ever
  stylesheet.css         # only if loaded explicitly
  schemas/*.gschema.xml
  install.sh             # symlink/enable/unlink script
```

UUID format `extension-id@namespace`; the install directory name MUST equal the uuid.
Shared helper modules must import neither `St`/`Clutter`/`Meta`/`Shell` nor
`Gtk`/`Gdk`/`Adw` — the two processes are isolated, and `prefs/`-only modules belong in a
`prefs/` directory so the split is visible.

## Import paths (critical — either one silently breaks loading)

- **extension.js**: `resource:///org/gnome/shell/extensions/extension.js` (lowercase `shell`)
- **prefs.js**: `resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js` (capital
  `Shell/Extensions`, path `js/extensions/prefs.js`)

## Lifecycle contract (the rejection hot spots)

- `destroy()` order: remove sources → disconnect signals → release children →
  `super.destroy()` **last**.
- `enable()` and `disable()` sit next to each other; no method aliasing.
- The owner of a resource cleans it up: whoever connects, adds a source, or opens a socket
  also removes it. Never initialise in one class and clean up in another.
- No `this._destroyed` / `this._enabled` guards. Null the owner's reference instead; after
  `destroy()` the instance is never used again.
- Source removal is written **adjacent** to creation, and an existing source is removed
  before a new one is created.
- `GObject.Object.run_dispose()` is not called; if it truly is required, the line carries a
  comment explaining why.
- `disable()` also cancels in-flight async work — a callback firing afterwards writes into a
  dead object.

## Code shape

- No `try`/`catch` around calls that do not throw in normal operation (`destroy()`,
  `connect()`, `disconnect()`, `GLib.Source.remove()`).
- No `?.` and no `typeof x === 'function'` guards for one fixed shell version.
- No `Lang`, `Mainloop`, `ByteArray` (ES classes, `GLib.timeout_add`,
  `TextEncoder`/`TextDecoder`).
- Entry point stays small; logic lives in single-responsibility modules; duplicated blocks
  get a helper.
- Icons: `St.Icon`/`icon_name` in the shell, `Gtk.Image` in prefs — never emoji; progress
  uses `ui.BarLevel`, not ASCII art.
- Lines ≤ 200 characters; comments explain *why*, never restate code.
- Logging stays minimal: `logError(e, 'extension-name')` for real failures, nothing per tick.
- `GObject.registerClass` with `Signals` for custom signals; `emit` with the declared arg
  count; prefer `constructor()` over `_init()`.

## Async work in the shell

The shell's main loop is the desktop. A blocking read freezes it; a latched in-flight flag
freezes the feature just as well. `GLib.Thread.try_new()` is not introspectable in GJS —
use `GLib.idle_add` for short synchronous work.

- Every socket/process call is async (`*_async` + `*_finish`, or `Gio._promisify` + `await`).
- Each request runs under a `Gio.Cancellable` plus a watchdog timeout that cancels it, so a
  peer that accepts and never answers cannot latch the poller. The re-entry flag is cleared
  on **every** exit path, including cancellation and write failure.
- Validate the reply before using a field:
  `typeof payload === 'object' && payload !== null && typeof payload.field === 'number'`.
  `JSON.parse('null')` or a truncated line must become "offline", never a TypeError inside a
  GCallback.
- Empty replies, write failures and read failures take the **same** offline path — one
  state, not four.
- Nothing from a payload is interpolated straight into UI text; normalise once at the
  transport boundary so missing keys cannot render `undefined %`.

## Subprocesses and IPC

- Prefer D-Bus: your own service, or `Gio.DesktopAppInfo.new('<app>.desktop').launch([], null)`
  to open an app, instead of `Gio.Subprocess.new(['binary'])`.
- If a process is unavoidable: no shipped binaries, silence `stdout`/`stderr`, reap it with
  `wait_check_async`, and never run a user-writable script with elevated rights.
- Standalone GJS scripts begin with `#!@GJS@ -m`.

## gettext (GNOME 45+ ESM)

- `gettext` from `extension.js` is callable only while extension code runs. Calling `_()` at
  module-import time throws `gettext can only be called from extensions` and the extension
  never loads.
- Pass `_` into helper constructors (`new Indicator(settings, _)`); helpers never import it.
- In `prefs.js` use `this.gettext.bind(this)`.
- Add `gettext-domain` to `metadata.json`.

## metadata.json

- `uuid` = `extension-id@namespace`; namespace is a real domain or account
  (`username.gitlab.io`), never `gnome.org`.
- `shell-version` lists only stable releases actually tested (one development release
  allowed) — never "the future".
- `version` is **absent**: EGO assigns it. `version-name` is fine.
- `session-modes` is absent unless `unlock-dialog` is genuinely required; then `disable()`
  must say why and keyboard signals must be dropped in that mode.
- `url` points at the issue tracker; no speculative keys.
- Settings: `settings-schema` in metadata, schema ID based on
  `org.gnome.shell.extensions`, path under `/org/gnome/shell/extensions`, file named
  `<schema-id>.gschema.xml`, used via `this.getSettings()` with no argument.

## Shipping

- The EGO zip has `metadata.json` at its **root** (no `<repo>/` or `<uuid>/` wrapper) and no
  tests, packaging or build files — build it from the installed tree, not the checkout.
- License must be GPL-2.0-or-later-compatible; borrowed code needs attribution;
  `SPDX-License-Identifier` headers help reviewers.
- No telemetry, no obfuscation, no minified output.
- AI-generated code carries
  `// Generated with AI for personal use.` and the "do not upload to EGO unless you
  understand and can maintain this code" notice, and removes those lines before any upload.

## Install for live editing

```sh
UUID=name@domain.tld
EXT=~/.local/share/gnome-shell/extensions/$UUID
ln -sfn "$PWD" "$EXT"
```

GNOME Shell scans `~/.local/share/gnome-shell/extensions` only at session start (Wayland), so
a freshly symlinked extension needs one re-login. After that, `DisableExtension` +
`EnableExtension` toggle it live; `ReloadExtension` is not implemented on GNOME 50.2, so code
edits also need a restart.

```sh
gdbus call --session --dest org.gnome.Shell.Extensions \
  --object-path /org/gnome/Shell/Extensions \
  --method org.gnome.Shell.Extensions.EnableExtension <uuid>   # (true,) for known extensions
gdbus call --session --dest org.gnome.Shell.Extensions \
  --object-path /org/gnome/Shell/Extensions \
  --method org.gnome.Shell.Extensions.GetExtensionInfo <uuid>   # ({}), for unknown
gdbus call --session --dest org.gnome.Shell.Extensions \
  --object-path /org/gnome/Shell/Extensions \
  --method org.gnome.Shell.Extensions.GetExtensionErrors <uuid> # must be (@as [],)
```

`UninstallExtension` (and `gnome-extensions uninstall`) **follows symlinks** and deletes the
real checkout, `.git` included. Never call it on a symlinked extension: `rm` the symlink.

GSettings schemas: compile into `schemas/` and the user schema dir
(`glib-compile-schemas --strict --targetdir=schemas schemas`), and add the uuid to
`org.gnome.shell enabled-extensions` so it survives the next login.

## Packaging

- `gnome-extensions pack` segfaults in some CI images (Fedora 41). Build the zip manually
  from the installed tree; include helper modules with `--extra-source` if you do use it.
- ZIP layout: files at the archive root, `schemas/` as a subdirectory.
- CI gotchas: `[skip ci]` poisons the commit for every pipeline; `CI_REPOSITORY_URL` embeds
  the job token (use `CI_PROJECT_URL`); `python3` may be absent before `before_script`
  installs it (use `sed`); YAML colons in `script:` need block scalars.

## Review procedure

Run against the code being reviewed, in this order.

1. **Static greps** — every hit is a finding:

   ```sh
   grep -nE 'run_dispose|\?\.|typeof [a-zA-Z_.]+ === .function' *.js
   grep -nE 'new Lang|imports\.mainloop|ByteArray|Gtk\.|Gdk\.|Adw\.' *.js
   grep -nE 'timeout_add|Gio\.Cancellable|Gio\.Subprocess' *.js
   grep -nE 'console\.(log|error)|print\(' *.js
   grep -n '"version"\|"session-modes"\|"settings-schema"' metadata.json
   awk 'length > 200 {print FILENAME":"FNR": "length}' *.js
   ```

2. **Lifecycle read-through**: for every object created in `enable()`/the constructor find
   its destruction; for every `connect()` the `disconnect()`; for every source its removal,
   adjacent to the creation.
3. **Async audit**: for each `*_async` call, confirm cancellable, watchdog, in-flight flag
   cleared on every exit path, and payload validation.
4. **Parse check** without a session: `gjs -m extension.js` must fail on `resource://`
   imports, never with a `SyntaxError`.
5. **Install and observe**: symlink, re-login on Wayland, `GetExtensionErrors` must answer
   `(@as [],)`.
6. **Package check**: build the zip, extract it, confirm `metadata.json` at the root.

## Common AI-generated defects

| Symptom | Why it fails | Fix |
| --- | --- | --- |
| `if (this._destroyed) return;` in `destroy()` | explicitly discouraged; double-free logic | null the owner's reference |
| `run_dispose()` in teardown | disposes a live GObject; callbacks write into it | disconnect + drop references |
| `try { GLib.Source.remove(id); } catch {}` | removal does not throw | plain call |
| `this._x?.destroy()` | optional chaining on a guaranteed value | plain call or explicit `if` |
| `_busy` set before an async call | latches forever when the peer never answers | cancellable + watchdog + clear on every path |
| one `read_bytes_async(16384)` for a line protocol | silent truncation, silent empty reply | accumulate/read a line, cap the size, validate |
| `JSON.parse` result used unchecked | `null`/array payload → TypeError in a GCallback | validate type and fields first |
| `Gio.Subprocess.new(['some-gui'])` | unreaped child, inherited stdio | `Gio.DesktopAppInfo`, or reap + silence |
| `"version": 1` in metadata | EGO owns it | delete it |
| zip of the checkout | `metadata.json` nested one level too deep; tests shipped | zip the installed tree |
