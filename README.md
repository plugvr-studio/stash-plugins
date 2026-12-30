<img src="docs/plugvr-icon.svg" width="96" alt="The PlugVR icon: a lit plug">

# PlugVR Stash plugins

## Install

Add the **PlugVR** plugin source to Stash once to install any of the plugins below.

1. In Stash, open **Settings → Plugins**.
2. Under **Available Plugins**, select **Add source** and enter:
   - **Name:** `PlugVR`
   - **Source URL:** `https://plugvr-studio.github.io/stash-plugins/main/index.yml`
   - **Local path:** `plugvr`
3. Open the PlugVR source, select the plugins you want, then select **Install**.

Each plugin installs and updates on its own. To update, open
**Installed Plugins** and select **Check for updates**.

## Plugins

[Stash](https://stashapp.cc) plugins by PlugVR Studio. Pair QR shows the setup
QR code for [PlugVR](https://plugvr.app), a VR player for Stash on Meta Quest 3
and 3S.

| Plugin | What it does | Requires |
|--------|--------------|----------|
| [Pair QR](plugins/pair-qr) | Generates pairing codes for PlugVR and StashXR, or a QR code from custom text. | Stash v0.27.0 |
| [Reset resume time and play count](plugins/reset-resume) | Sets Resume Time, Play Count or both to 0 for every scene, or only for scenes with chosen tags. Play Duration stays unchanged. | Stash v0.27.0 |
| [Delete from Player](plugins/delete-from-player) | Shows the video file size beside a trash button that opens Stash's delete confirmation. | Stash v0.28.0 |

## Screenshots

### Pair QR

In **Settings → Security**, next to the API key. Check the destination before pairing.
Prefer HTTPS. If the server address or proxy path changes, reload the intended
server page before pairing. The screenshot uses a sample URL and key.
Set **Default mode** to PlugVR, StashXR or Custom in **Settings → Plugins → Pair QR**.
See the [format guide](plugins/pair-qr#use-pair-qr) or open the [interactive demo](plugins/pair-qr/preview.html) from a local checkout.

<img src="docs/screenshots/pair-qr-setting.png" width="771" alt="The Pair QR row in Settings → Security, with a Show QR code button">

<img src="docs/screenshots/pair-qr-dialog.png" width="342" alt="The Pair QR dialog with PlugVR selected, a server name and a pairing code">

### Reset resume time and play count

In **Settings → Tools**. **Options…** opens a dialog: reset Resume Time, Play Count or both, on every scene or
only on scenes with the tags you pick. Changes to the selection or the values
being reset require another confirmation. Pause playback until the reset
finishes. Switching settings tabs leaves the job running. Return to **Tools**
for progress, results or a review of the remaining scenes.

<img src="docs/screenshots/reset-resume-setting.png" width="770" alt="The Reset resume time and play count row in Settings → Tools, with an Options button">

<img src="docs/screenshots/reset-resume-dialog.png" width="500" alt="The Reset Resume Time and Play Count dialog: both switched on, Scenes with tags chosen with the VR tag, 10 scenes will have Resume Time reset and 3 Play Count; Play Duration is kept, play history and Last Played are cleared, and the reset cannot be undone">

### Delete from Player

In the scene player's control bar. The size belongs to the video playing in Stash.
Moving to another scene dismisses the shortcut's delete confirmation.
[Choose whether to show the button and file size](plugins/delete-from-player#settings)
in the plugin settings.

<img src="docs/screenshots/delete-player-controls.png" width="770" alt="Stash player controls with a trash button and video file size next to fullscreen">

<img src="docs/screenshots/delete-player-dialog.png" width="500" alt="Stash's Delete Scene confirmation with options to delete the video file and generated supporting files">

## Report a problem

Open an issue at
[github.com/plugvr-studio/stash-plugins/issues](https://github.com/plugvr-studio/stash-plugins/issues).

## How publishing works

GitHub Actions runs the plugin tests, isolated build tests and package checks
on pull requests. Pushes to `main` affecting plugins, vendored code, build
scripts, tests or workflows also run these checks. Only successful pushes
or manual runs on `main` can publish the verified packages to GitHub Pages.
The deployment job alone has publishing permissions. Deployments run one at
a time. Each job checks the current history of `main` before publishing and
skips builds superseded by changes to the paths in the workflow's push filter.

A plugin's id is the name of its `.yml` file (`pair-qr`, `reset-resume`,
`delete-from-player`). Stash installs each plugin into a folder with that name,
so keep these IDs stable. Each index version combines the manifest version
and the short Git hash of the last change to that plugin, excluding Markdown
and `preview.html`. Documentation-only commits do not trigger plugin updates.
Local builds append `-dirty` to an affected plugin's version when any packaged
file differs from `HEAD`. Set `RELEASE=1` to reject these inputs, as CI does.

### Local verification

Use a checkout with Git history, Node.js, Bash, Ruby 3.1 or later, Info-ZIP
(`zip` and `unzip`) and `sha256sum`. From the repository root, run

```sh
node scripts/check.js
node --test
ruby test/workflow.rb
bash test/build-site.sh
bash build_site.sh _site/main
ruby scripts/check-yaml.rb plugins/*/*.yml _site/main/index.yml
```

`bash build_site.sh` defaults to `_site`. The only other output location
is `_site/main`, which preserves the public `/main/index.yml` path. Both
commands replace the generated `_site` tree after validating the staged
index and each ZIP against its manifest and source files. The builder fixes
timestamps and permissions on temporary copies so repeated builds produce
identical archives. [The installation check](scripts/check-installed.js)
lists required files independently, loads each ZIP's scripts in manifest
order with a minimal Stash API and exercises the bundled QR encoder. Update
that checklist when changing the files a plugin needs. Keep unrelated
files outside `_site`. The builder refuses symlinks and unrecognized output.

## License

[AGPL-3.0](LICENCE). `plugins/pair-qr/qrcode.js` is the QR Code Generator for
JavaScript by Kazuhiko Arase, licensed under the MIT license.
See [vendored JavaScript](docs/vendor/README.md) for the encoder and demo
dependencies, versions and checksums.
