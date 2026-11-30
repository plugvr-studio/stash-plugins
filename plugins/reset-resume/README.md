# Reset resume time

A [Stash](https://stashapp.cc) UI plugin that sets Resume Time to 0 for every
scene, or only for scenes with chosen tags. Play Count and Play Duration stay
unchanged.

The action appears in **Settings → Tools**. **Choose scenes…** opens a dialog:

- **All scenes**, or **Scenes with tags**, picked with Stash's own tag field.
- With more than one tag: **Any of these tags** or **All of these tags**.
- **Include sub-tags** (on by default): a tag also covers the tags under it.

The dialog counts the scenes that have a resume time and will be reset, and the
reset runs only after you select **Reset** there. It cannot be undone. The
dialog remembers your last choice until the page is reloaded.

<img src="../../docs/screenshots/reset-resume-setting.png" width="770" alt="The Reset resume time row in Settings → Tools, with a Choose scenes button">

<img src="../../docs/screenshots/reset-resume-dialog.png" width="500" alt="The Reset Resume Time dialog with Scenes with tags chosen and the VR tag picked: 10 scenes tagged VR will be reset, Play Count and Play Duration are kept, and the reset cannot be undone">

## Requirements

Stash v0.27.0 or later.

## Install

1. In Stash, open **Settings → Plugins**.
2. Under **Available Plugins**, select **Add source** and enter:
   - **Name:** `PlugVR`
   - **Source URL:** `https://plugvr-studio.github.io/stash-plugins/main/index.yml`
   - **Local path:** `plugvr`
3. Open the PlugVR source, select **Reset resume time**, then select **Install**.

To update, open **Installed Plugins** and select **Check for updates**.

## Preview

Open `preview.html` in a browser to check the interface without a running
Stash.
