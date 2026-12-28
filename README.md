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

In **Settings → Security**, next to the API key. The QR code in the screenshot holds a sample URL and key.
Choose PlugVR (the default), StashXR or Custom. See the [format guide](plugins/pair-qr#use-pair-qr) or open the [interactive demo](plugins/pair-qr/preview.html) from a local checkout.

<img src="docs/screenshots/pair-qr-setting.png" width="771" alt="The Pair QR row in Settings → Security, with a Show QR code button">

<img src="docs/screenshots/pair-qr-dialog.png" width="342" alt="The Pair QR dialog with PlugVR selected, a server name and a pairing code">

### Reset resume time and play count

In **Settings → Tools**. **Options…** opens a dialog: reset Resume Time, Play Count or both, on every scene or
only on scenes with the tags you pick. The dialog shows how many scenes will be reset before you confirm.

<img src="docs/screenshots/reset-resume-setting.png" width="770" alt="The Reset resume time and play count row in Settings → Tools, with an Options button">

<img src="docs/screenshots/reset-resume-dialog.png" width="500" alt="The Reset Resume Time and Play Count dialog: both switched on, Scenes with tags chosen with the VR tag, 10 scenes will have Resume Time reset and 3 Play Count; Play Duration is kept, play history and Last Played are cleared, and the reset cannot be undone">

### Delete from Player

In the scene player's control bar. The size belongs to the video playing in Stash.
[Choose whether to show the button and file size](plugins/delete-from-player#settings)
in the plugin settings.

<img src="docs/screenshots/delete-player-controls.png" width="770" alt="Stash player controls with a trash button and video file size next to fullscreen">

<img src="docs/screenshots/delete-player-dialog.png" width="500" alt="Stash's Delete Scene confirmation with options to delete the video file and generated supporting files">

## Report a problem

Open an issue at
[github.com/plugvr-studio/stash-plugins/issues](https://github.com/plugvr-studio/stash-plugins/issues).

## How publishing works

This repository uses the
[Stash plugins source template](https://github.com/stashapp/plugins-repo-template).
On every push to `main` that changes `plugins/`, GitHub Actions runs
`build_site.sh`, which zips each folder in `plugins/` and writes `index.yml`,
then deploys both to GitHub Pages.

A plugin's id is the name of its `.yml` file (`pair-qr`, `reset-resume`,
`delete-from-player`). Stash installs each plugin into a folder with that name,
so do not rename them. Stash offers an update whenever a plugin folder has a
newer commit.

## License

[AGPL-3.0](LICENCE). `plugins/pair-qr/qrcode.js` is the QR Code Generator for
JavaScript by Kazuhiko Arase, licensed under the MIT license.
