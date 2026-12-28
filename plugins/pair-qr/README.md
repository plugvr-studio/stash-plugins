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

<img src="../../docs/screenshots/pair-qr-setting.png" width="771" alt="The Pair QR row in Settings → Security, with a Show QR code button">

The screenshots use a sample server and credentials.

### PlugVR

PlugVR is selected when the page loads. Edit **Server name** to change how
PlugVR lists this server, or use the dice to pick a different warehouse word.
An empty name uses the suggestion shown in the field.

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

Enter a link, multiline text or a template. These placeholders are optional.

| Placeholder | Value |
|-------------|-------|
| `{url}` | The current Stash address, including any reverse proxy path |
| `{apiKey}` | The current API key, or an empty string on servers without a login |
| `{name}` | The server name shared with PlugVR. The name field appears when you use this placeholder. |

Everything else is encoded as typed. For example, `{apiKey}` alone produces
a code containing only the key when one is available. If the template is
JSON, Pair QR escapes the inserted values so quotes in names are safe.

<img src="../../docs/screenshots/pair-qr-editor.png" width="342" alt="Custom selected with two lines of text and a live QR code">

The selected format, name and custom text stay in memory while the page is
open. Reloading returns to PlugVR with a new random name and an empty draft.

## Stash opened at localhost

If Stash is open at `localhost`, `127.0.0.1` or another address that means
"this computer", a headset or phone would try to connect to itself. Pair QR
warns you above the code. Open Stash at its network address (such as
`http://192.168.1.20:9999`) and show the code from there, or use **Custom**
and enter the reachable address in your template. Pair QR checks only the
address itself. It cannot tell what a name such as `mypc` points to.

## Stash without a username and password

With no login, the pairing codes work only on the same network as Stash. To
pair from other networks too, set a username and password under
**Credentials** in **Settings → Security**, then select **Generate API key**.
Both apps can then pair using the key. StashXR can also pair with a password.

When credentials are removed, Stash keeps the old API key, and that key works
again as soon as any credentials are set. Pair QR leaves it out of the code
too. After setting credentials, generate a new key, which retires the old one.

## Preview

Open [preview.html](preview.html) in a browser from a local checkout. The
offline demo runs the plugin with sample data. Switch server scenarios to
see what a scanner reads, including the no-login and reverse proxy cases.

The demo uses [Preact 10.27.2](../../docs/vendor/preact-10.27.2/LICENSE)
under the MIT license. Stash supplies React when the plugin is installed.
The plugin bundles the [PlugVR icon](https://plugvr.app/favicon.svg) and
[StashXR logo](https://www.stashxr.com/logo.svg) locally.

## Third-party code

`qrcode.js` is the QR Code Generator for JavaScript by Kazuhiko Arase,
licensed under the MIT license. "QR Code" is a registered trademark of DENSO
WAVE INCORPORATED. This copy is wrapped so it doesn't add a global `qrcode` to
Stash's page, where another plugin may have its own copy; the library code is
unchanged.
