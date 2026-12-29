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

The dialog counts distinct scenes for each option. When at least one scene
can be reset, review the counts and select the red **Reset** button. The
reset is permanent. The dialog remembers your last choice while you stay on
the page.

Before writing, the plugin checks the matching scene IDs and each selected
value again. If a scene was added or removed, or its Resume Time or Play
Count changed for a selected option, the dialog reports the counts separately
and asks you to confirm again. A failed check stops both options before any
write. Once the reset starts, only the approved IDs for each option can be
reset, in batches of up to 50.

Only one reset can run on this Stash page at a time. A confirmed reset keeps
running when you switch settings tabs. Return to **Tools** to see progress
or the result. Keep the page open until it finishes. Reloading clears the
job and its retry list. Stash may still finish a batch it already received.
The plugin never restarts a job automatically.

**Pause playback until the reset finishes.** A new play or resume position
on an approved scene can still be cleared between the check and the write.
The reset mutations in [Stash v0.27.0](https://github.com/stashapp/stash/blob/v0.27.0/graphql/schema/schema.graphql#L256-L269)
and [v0.32.1](https://github.com/stashapp/stash/blob/v0.32.1/graphql/schema/schema.graphql)
have no condition to check for newer activity.

<img src="../../docs/screenshots/reset-resume-setting.png" width="770" alt="The Reset resume time and play count row in Settings → Tools, with an Options button">

<img src="../../docs/screenshots/reset-resume-dialog.png" width="500" alt="The Reset Resume Time and Play Count dialog: both switched on, Scenes with tags chosen with the VR tag, 10 scenes will have Resume Time reset and 3 Play Count; Play Duration is kept, play history and Last Played are cleared, and the reset cannot be undone">

### If a reset stops partway

The plugin stops sending batches after an error. For each option it reports
confirmed resets, explicit failures, unknown outcomes and unattempted scenes.
An unknown write may have taken effect, for example if the connection closed
before Stash replied.

Select **Review remaining…** to see the original filters, including tag names,
match mode and sub-tag choice. For each option the review includes only
failed, unknown or unattempted scenes that still match. Confirmed resets are
excluded. Check for new activity before confirming the retry. The plugin
checks the IDs and selected values again before writing. If verification
fails, you can review the same remaining scenes again.

**New reset…** opens a separate selection that can include new scenes.
Canceling keeps the previous retry available. Confirming replaces it immediately,
even if the new selection fails verification.

## Preview

Open `preview.html` in a browser to check the interface without a running
Stash.
