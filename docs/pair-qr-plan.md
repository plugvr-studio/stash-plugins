# Pair QR format picker

1. Match the pairing apps. Keep [PlugVR's JSON](https://plugvr.app/setup-qr.schema.json)
   as the default. The [StashXR setup page](https://stashxr.com/setup) builds
   `STASHXR1:` followed by compact JSON. Use the same server URL and API key
   Stash already provides to Pair QR. Never include a leftover key after login
   is disabled. Offer password pairing for StashXR even without an API key.
   Prefill the username and ask the user to enter the password. Generate
   `STASHXR1:{"url":"…","auth":"password","user":"…","pass":"…"}` only on
   request. Trim the username and preserve the password exactly.
2. Show PlugVR, StashXR and Custom above the code, each with a local icon.
   Keep the server name and dice for PlugVR. Show a multiline editor for Custom
   with optional server placeholders. Remember the custom draft and server
   name until reload. Discard password inputs and codes on method or format
   changes and dialog close. Mask passwords in the demo inspector.
3. Generate the code on the device. Keep the existing localhost, missing key,
   loading and error states. Let plain custom text work independently of the
   settings query. Keep a four-module white border for scanning.
4. Make `plugins/pair-qr/preview.html` an interactive demo of the plugin with
   sample credentials and switchable server states. Refresh the screenshots.
5. Decode the rendered codes for the cases below. Check quotes, Unicode,
   empty and oversized text, switching formats, small screens and keyboard
   navigation. Run the repository checks and review the diff.

| Format | With an API key | Without a login |
| --- | --- | --- |
| PlugVR | `{"url":"…","apiKey":"…","name":"…"}` | `{"url":"…","name":"…"}` |
| StashXR | `STASHXR1:{"url":"…","auth":"apikey","key":"…"}` | `STASHXR1:{"url":"…","auth":"none"}` |
| Custom | User text with optional `{url}`, `{apiKey}`, `{name}` | The same, with an empty `{apiKey}` |
