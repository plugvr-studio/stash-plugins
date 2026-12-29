# Delete from Player

## Install

A [Stash](https://stashapp.cc) UI plugin that adds a trash button to the scene
player and shows the size of the file used for playback.

1. In Stash, open **Settings → Plugins**.
2. Under **Available Plugins**, select **Add source** and enter:
   - **Name:** `PlugVR`
   - **Source URL:** `https://plugvr-studio.github.io/stash-plugins/main/index.yml`
   - **Local path:** `plugvr`
3. Open the PlugVR source, select **Delete from Player**, then select **Install**.

If you've already added the PlugVR source, start at step 3. To update, open
**Installed Plugins** and select **Check for updates**.

### Requirements

Stash v0.28.0 or later.

The shortcut uses Stash's built-in Delete Scenes dialog. If Stash cannot
provide that dialog or the scene page's deletion callback, the shortcut
stays hidden. Stash's own scene menu remains available.

## Settings

In **Settings → Plugins**, find **Delete from Player** and expand its settings
if the row is collapsed. The button and file size are visible by default.

- **Hide delete button** removes the button from the player controls.
- **Hide file size** shows just the trash icon. Stash saves this preference even
  while the button is hidden.

<img src="../../docs/screenshots/delete-player-settings.png" width="770" alt="Delete from Player settings in Stash with Hide delete button and Hide file size switches">

## Delete a scene

Select **Delete scene** to pause playback and open Stash's usual confirmation
dialog. To remove the video files from disk too, check the file deletion option
before confirming. If the scene has multiple files, Stash shows which paths it
will delete.

Opening the dialog from fullscreen returns to the scene page so the
confirmation is visible. If the queue moves to another scene while the
confirmation is open, the plugin dismisses it. Select **Delete scene** again
to review the new scene. Moving to another scene cannot cancel a deletion
you already confirmed.

<img src="../../docs/screenshots/delete-player-controls.png" width="770" alt="Stash player controls with a trash button and video file size next to fullscreen">

<img src="../../docs/screenshots/delete-player-dialog.png" width="500" alt="Stash's Delete Scene confirmation with options to delete the video file and generated supporting files">

## Preview

Open `preview.html` in a browser to try the settings, button and confirmation
with sample data and no running Stash.
