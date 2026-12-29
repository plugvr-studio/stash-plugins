# Vendored JavaScript

The Pair QR demo loads the Preact core and hooks UMD builds from
[preact@10.27.3](https://registry.npmjs.org/preact/-/preact-10.27.3.tgz).
This is the [patched 10.27 release](https://github.com/preactjs/preact/security/advisories/GHSA-36hm-qxxp-pg3m).
Copy both files and LICENSE together. The demo runs offline, and the plugin ZIP
does not include Preact.

[Pair QR's encoder](../../plugins/pair-qr/qrcode.js) is based on
[qrcode-generator@1.4.4](https://registry.npmjs.org/qrcode-generator/-/qrcode-generator-1.4.4.tgz)
by Kazuhiko Arase (MIT). The local copy wraps the library in an immediately
invoked function and replaces the AMD/CommonJS export with a return value
assigned to `window.PairQrQrcode`. It selects the bundled UTF-8 conversion
function without changing the page's global `qrcode`. The encoder body is
unchanged.

## SHA-256 checksums

Verify the npm package archives with `npm pack --ignore-scripts` using the
exact versions above, then compare the extracted files with `sha256sum`.
The local JavaScript uses LF line endings.

| File | SHA-256 |
| --- | --- |
| preact-10.27.3.tgz | `dfa1131e339c0d41d62bcfccb4e5ad408da6fbb31aecbd2b610851449f1f48fe` |
| package/dist/preact.umd.js | `f28523c7651c99e50720a16c83a543198394b06cf6cca02504cbd248ab6b4457` |
| package/hooks/dist/hooks.umd.js | `c2a0121123419a0788e7a3e0adde79f9f9dc9d455c918abbfe6f74651b4be054` |
| qrcode-generator-1.4.4.tgz | `ab6ed47d378877441deae95972e07b2716c26545a735a23aa6b9d442b33026ed` |
| package/qrcode.js | `18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780` |
| plugins/pair-qr/qrcode.js | `cd9e3fd5d789641675b645da22406035d55bcfaee22443487389e1e68d366728` |
