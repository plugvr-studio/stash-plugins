# Reset resume time and play count

## Install

A [Stash](https://stashapp.cc) UI plugin that sets Resume Time, Play Count or
both to 0 for every scene, or only for scenes with chosen tags. Play Duration
stays unchanged.

1. In Stash, open **Settings → Plugins**.
2. Under **Available Plugins**, select **Add source** and enter:
   - **Name:** `PlugVR`
   - **Source URL:** `https://plugvr-studio.github.io/stash-plugins/main/index.yml`
   - **Local path:** `plugvr`
3. Open the PlugVR source, select **Reset resume time and play count**, then select **Install**.

If you've already added the PlugVR source, start at step 3. To update, open
**Installed Plugins** and select **Check for updates**.

### Requirements

Stash v0.27.0 or later.

## Reset scenes

Play Count is Stash's scene view counter. Reset scenes will match an Unwatched
filter that uses **Play Count = 0**.

The action appears in **Settings → Tools**. **Options…** opens a dialog:

- **What to reset:** switch on **Resume Time**, **Play Count** or both.
  Resetting Play Count deletes the scene's recorded plays, so its play history
  and Last Played are cleared too.
- **Which scenes:** **All scenes**, or **Scenes with tags**, picked with Stash's
  own tag field.
- With more than one tag: **Any of these tags** or **All of these tags**.
- **Include sub-tags** (on by default): a tag also covers the tags under it.

The dialog shows how many scenes each option will change. When the count is
ready and at least one scene can be reset, select the red **Reset** button to
apply the changes. The reset is permanent. The dialog remembers your last
choice until the page is reloaded.

<img src="../../docs/screenshots/reset-resume-setting.png" width="770" alt="The Reset resume time and play count row in Settings → Tools, with an Options button">

<img src="../../docs/screenshots/reset-resume-dialog.png" width="500" alt="The Reset Resume Time and Play Count dialog: both switched on, Scenes with tags chosen with the VR tag, 10 scenes will have Resume Time reset and 3 Play Count; Play Duration is kept, play history and Last Played are cleared, and the reset cannot be undone">

## Preview

Open `preview.html` in a browser to check the interface without a running
Stash.
