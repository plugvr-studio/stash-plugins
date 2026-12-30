# Pair QR

## Install

Install **Pair QR** in [Stash](https://stashapp.cc) to pair with
[PlugVR](https://plugvr.app) or [StashXR](https://stashxr.com/setup), or
to generate a QR code from custom text.

1. In Stash, open **Settings → Plugins**.
2. Under **Available Plugins**, select **Add source** and enter:
   - **Name:** `PlugVR`
   - **Source URL:** `https://plugvr-studio.github.io/stash-plugins/main/index.yml`
   - **Local path:** `plugvr`
3. Open the PlugVR source, select **Pair QR**, then select **Install**.

If you've already added the PlugVR source, start at step 3. To update, open
**Installed Plugins** and select **Check for updates**.

### Requirements

Stash v0.27.0 or later.

## Use Pair QR

In **Settings → Security**, select **Show QR code** next to Pair QR. Choose
the app you want to scan with, or select **Custom** to enter your own text.
Keep codes containing an API key or password private.

To change the starting mode, open **Settings → Plugins → Pair QR** and enter
`PlugVR`, `StashXR` or `Custom` in **Default mode**. Capitalization doesn't
matter. A blank or unrecognized value uses PlugVR. You can still switch modes
in the dialog without changing the saved default.

**Prefer HTTPS.** Check the server address shown above the code, including
any reverse proxy path. HTTP can expose credentials in transit. A different
origin means the scheme, host or port differs from the page you opened.
In either case, verify that you trust the destination before selecting
**Allow pairing**. This approval applies only to the current address, app
and sign-in method. **Cancel approval** or close the dialog to clear it.

Pair QR checks Stash settings each time you open the dialog. After rotating
the key or changing login settings, close and reopen it. If the check fails,
select **Retry**. You can still use Custom text without `{apiKey}`.

Changing the server address or proxy path while Stash is open clears the
pairing code, password fields and approvals. Reload the intended server page
to pair at the new address. Returning to the original address starts a fresh
settings check.

Each QR code can hold up to 2,331 UTF-8 bytes, including formatting and
expanded placeholders. If the code is too large, shorten the name or text.
Pair QR never truncates the contents.

<img src="../../docs/screenshots/pair-qr-setting.png" width="771" alt="The Pair QR row in Settings → Security, with a Show QR code button">

The screenshots use a sample server and credentials.

### PlugVR

Edit **Server name** to change how PlugVR lists this server, or use the dice
to pick a different warehouse word. An empty name uses the suggestion shown
in the field.

<img src="../../docs/screenshots/pair-qr-dialog.png" width="342" alt="PlugVR selected with a server name, dice button and pairing code">

The [PlugVR setup guide](https://plugvr.app/setup#qr-plugin) shows how to
scan the code. Its [JSON schema](https://plugvr.app/setup-qr.schema.json)
uses the following fields. Pair QR omits `apiKey` if Stash has no login.

```json
{"url":"{url}","apiKey":"{apiKey}","name":"{name}"}
```

### StashXR

Choose **StashXR**. If Stash has a login, **Sign in with** defaults to
**API key**. You can also choose **Password**, even if you have no API key.
Check the prefilled username, enter your password and select **Generate QR code**.
If Stash has no login, Pair QR automatically generates a code without credentials.

**Anyone who scans the code can read your password.** Pair QR generates it
locally and removes the input fields when the code appears. Select **Clear code**
after scanning. Switching methods, changing formats or closing the dialog also
discards the password code.

<img src="../../docs/screenshots/pair-qr-stashxr.png" width="342" alt="StashXR with API key selected">
<img src="../../docs/screenshots/pair-qr-password.png" width="342" alt="StashXR with a username, masked password and Generate QR code button">

The [StashXR setup page](https://stashxr.com/setup) prefixes compact JSON
with `STASHXR1:`. The three formats look like this.

```text
STASHXR1:{"url":"{url}","auth":"apikey","key":"{apiKey}"}
STASHXR1:{"url":"{url}","auth":"password","user":"demo","pass":"example"}
STASHXR1:{"url":"{url}","auth":"none"}
```

### Custom

Custom starts with `{apiKey}`. Select **Include API key** to generate a QR code
containing only your key, or replace the text with a link, multiline text or
your own template. These placeholders are optional.

| Placeholder | Value |
|-------------|-------|
| `{url}` | The current Stash address, including any reverse proxy path |
| `{apiKey}` | The current API key, or an empty string on servers without a login |
| `{name}` | The server name shared with PlugVR. The name field appears when you use this placeholder. |

Everything else is encoded as typed. If the template is JSON, Pair QR escapes
the inserted values so quotes in names are safe.

**Review the entire template before selecting Include API key.** Custom text
can send your key anywhere. The Stash address shown in the dialog applies to
`{url}` only. Opening a generated link can put the key in logs. Anyone who
scans the code can read it. Editing the text or the server name clears your
approval.

<img src="../../docs/screenshots/pair-qr-editor.png" width="342" alt="Custom selected with two lines of text and a live QR code">

The selected format, name and custom text stay in memory while the page is
open. Reloading returns to your default mode with a new random name and
resets Custom to `{apiKey}`.

## Stash opened at localhost

If Stash is open at `localhost`, `127.0.0.1` or another address that means
"this computer", a headset or phone would try to connect to itself. Pair QR
warns you above the code. Open Stash at its network address (such as
`https://stash.example.com`) and show the code from there, or use **Custom**
and enter the reachable address in your template. Pair QR checks only the
address itself. It cannot tell what a name such as `mypc` points to.

## Stash without a username and password

Access depends on your Stash and network settings. Pair QR omits the API
key when Stash has no username, even if a previous key remains in settings.
After setting a username and password under **Credentials** in **Settings →
Security**, select **Generate API key** to replace any old key. Both apps can
then pair using the new key. StashXR can also pair with a password.

## Preview

Open [preview.html](preview.html) in a browser from a local checkout. The
offline demo runs the plugin with sample data. Change **Default mode** to
see how Pair QR opens. Switch server scenarios to
see what a scanner reads, including the no-login, reverse proxy and HTTP
cases. Try **Settings unavailable** and select **Retry** to simulate recovery.

The demo uses [Preact 10.27.3](../../docs/vendor/preact-10.27.3/LICENSE)
under the MIT license. Stash supplies React when the plugin is installed.
The plugin bundles the [PlugVR icon](https://plugvr.app/favicon.svg) and
[StashXR logo](https://www.stashxr.com/logo.svg) locally.

## Third-party code

`qrcode.js` is the QR Code Generator for JavaScript by Kazuhiko Arase,
licensed under the MIT license. "QR Code" is a registered trademark of DENSO
WAVE INCORPORATED. The local wrapper keeps `qrcode` separate from other
plugins. See the [upstream versions and checksums](../../docs/vendor/README.md).
