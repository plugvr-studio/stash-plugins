(function () {
  "use strict";

  try {
    load();
  } catch (err) {
    console.error("Pair QR failed to load.", err);
  }

  function load() {
    const PluginApi = window.PluginApi;
    if (
      !PluginApi ||
      !PluginApi.React ||
      typeof PluginApi.React.createElement !== "function" ||
      typeof PluginApi.React.Component !== "function" ||
      !PluginApi.patch ||
      typeof PluginApi.patch.after !== "function"
    ) {
      return;
    }

    const React = PluginApi.React;
    const e = React.createElement;

    // ---- Shared code: the same in every plugin in this repo. Change it in all
    // of them; scripts/check.js stops the deploy when the copies differ.

    const CONTACT_URL = "https://github.com/plugvr-studio/stash-plugins/issues";

    function errorText(err, fallback) {
      if (typeof err === "string" && err) {
        return err;
      }
      if (err && typeof err.message === "string" && err.message) {
        return err.message;
      }
      return fallback;
    }

    function isComponent(type) {
      if (typeof type === "function") {
        return true;
      }
      return Boolean(type && typeof type === "object" && type.$$typeof);
    }

    // owner[name] if it is a React component, else null.
    function pluginComponent(owner, name) {
      const value = owner && owner[name];
      return isComponent(value) ? value : null;
    }

    function bootstrap(name) {
      return pluginComponent(PluginApi.libraries && PluginApi.libraries.Bootstrap, name);
    }

    // A row in Stash's settings list: Stash's own Setting component, or the same
    // markup when Stash doesn't offer it to plugins.
    function settingRow(id, heading, subHeading, action) {
      const Setting = pluginComponent(PluginApi.components, "Setting");
      if (Setting) {
        return e(Setting, { id: id, heading: heading, subHeading: subHeading }, action);
      }
      return e(
        "div",
        { className: "setting", id: id },
        e(
          "div",
          null,
          e("h3", null, heading),
          e("div", { className: "sub-heading" }, subHeading)
        ),
        e("div", null, action)
      );
    }

    // Render failures stay inside this boundary. Stash's own elements are
    // rendered outside it, so a plugin error can't blank the settings page.
    class PluginBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false, detail: "" };
      }

      static getDerivedStateFromError(err) {
        return { failed: true, detail: errorText(err, "") };
      }

      componentDidCatch(err) {
        console.error(this.props.label + " failed.", err);
      }

      render() {
        if (!this.state.failed) {
          return this.props.children;
        }
        return e(
          "div",
          { className: "alert alert-danger", role: "alert" },
          e(
            "p",
            { style: { margin: 0 } },
            this.props.label + " failed and was disabled so Stash can keep working."
          ),
          this.state.detail
            ? e(
                "p",
                {
                  style: {
                    margin: "0.5rem 0 0",
                    fontSize: "0.875rem",
                    overflowWrap: "anywhere",
                  },
                },
                this.state.detail
              )
            : null,
          e(
            "p",
            { style: { margin: "0.5rem 0 0" } },
            "Report this to the plugin developer on ",
            e(
              "a",
              {
                href: CONTACT_URL,
                target: "_blank",
                rel: "noopener noreferrer",
                style: { color: "inherit", fontWeight: 600, textDecoration: "underline" },
              },
              "GitHub"
            ),
            "."
          )
        );
      }
    }

    // ---- End of shared code.

    const useConfigurationQuery =
      PluginApi.GQL && typeof PluginApi.GQL.useConfigurationQuery === "function"
        ? PluginApi.GQL.useConfigurationQuery
        : null;

    const NO_CLIENT_MESSAGE =
      "Pair QR could not use Stash's settings query. It needs Stash v0.27.0 or later.";

    const NO_KEY_MESSAGE =
      "Stash has no API key yet. Use the Generate button on the API key row to create one.";

    // Placeholders in the QR text, replaced when the code is drawn. url is the
    // address Stash is open at, e.g. http://192.168.1.100:9999, or
    // https://example.net/stash behind a proxy at a path. The name comes from
    // the server name field, with a fallback when blank.
    const PLACEHOLDERS = /\{(url|apiKey|name)\}/g;
    const URL_PLACEHOLDER = "{url}";
    const API_KEY_PLACEHOLDER = "{apiKey}";
    const NAME_PLACEHOLDER = "{name}";

    const FORMATS = [
      { name: "PlugVR", icon: "plugvr.svg" },
      { name: "StashXR", icon: "stashxr.svg" },
      { name: "Custom", icon: "custom.svg" },
    ];

    function defaultFormat(value) {
      const mode = typeof value === "string" ? value.trim().toLowerCase() : "";
      return FORMATS.find(item => item.name.toLowerCase() === mode)?.name ?? FORMATS[0].name;
    }

    // Warehouse words and slang. The name starts as one of them, picked at random
    // each time the page loads, so each scan gives PlugVR a name to list the
    // server under. An empty field gets one too (fallbackName below).
    const NAMES = [
      "Forklift", "Pallet Jack", "Loading Dock", "Cross Dock", "Pick Face",
      "Golden Zone", "Mezzanine", "Shrink Wrap", "Conveyor", "Dock Leveler",
      "Staging Lane", "Cycle Count", "Putaway", "Backorder", "Overstock",
      "Dead Stock", "Fast Mover", "Cold Store", "Reach Truck", "Order Picker",
      "Wave Pick", "End Cap", "Bill of Lading", "Packing Slip", "Load Bar",
      "Dunnage", "Skid", "Gaylord", "Pick Ticket", "Yard Dog",
      "Yard Goat", "Wheel Chock", "Cherry Picker", "Hand Truck", "Kitting",
      "Drop Trailer", "Floor Load", "Slip Sheet", "Clamp Truck", "Hi-Lo",
      "Tow Motor", "Walkie", "Lumper", "Tugger", "Deadhead",
      "Hot Pick", "Short Pick", "Cube Out", "Dock to Stock", "Swing Shift",
    ];

    function randomName() {
      return NAMES[Math.floor(Math.random() * NAMES.length)] || NAMES[0];
    }

    // A random name other than current (case ignored), for the dice button.
    function anotherName(current) {
      const now = String(current || "").trim().toLowerCase();
      const others = NAMES.filter(function (item) {
        return item.toLowerCase() !== now;
      });
      return others[Math.floor(Math.random() * others.length)] || NAMES[0];
    }

    // Keep manual choices on this page until the configured default changes.
    let lastDefault = FORMATS[0].name;
    let selectedFormat = null;
    let editedText = API_KEY_PLACEHOLDER;
    let editedName = randomName();
    // The name used while the field is empty, shown there in grey. Picked once
    // per page load, so the code does not change while the field stays empty.
    const fallbackName = randomName();

    function codeName(name) {
      return String(name || "").trim() ? name : fallbackName;
    }

    // Each dialog and retry mounts its own subscription. Never consume a
    // cached result or join an earlier dialog's in-flight network request.
    function useCurrentSettings() {
      if (!useConfigurationQuery) {
        return { error: NO_CLIENT_MESSAGE };
      }
      const result = useConfigurationQuery({
        fetchPolicy: "no-cache",
        notifyOnNetworkStatusChange: true,
        context: { queryDeduplication: false, fetchOptions: { cache: "no-store" } },
      });
      if (result?.loading) {
        return { loading: true };
      }
      const configuration = result?.data?.configuration;
      const general = configuration?.general;
      if (result?.error || result?.errors?.length || result?.partial ||
          typeof general?.username !== "string") {
        return { error: "Could not read the current Stash settings." };
      }
      const username = general.username.trim();
      // Stash can retain an API key after the login has been removed.
      const apiKey = username && typeof general.apiKey === "string" ? general.apiKey.trim() : "";
      const mode = configuration.plugins?.["pair-qr"]?.defaultMode;
      return { username, apiKey, defaultFormat: defaultFormat(mode) };
    }

    function withoutSlash(url) {
      return (url.origin + url.pathname).replace(/\/+$/, "");
    }

    // Resolve the proxy path against the page itself. An alternate base
    // never controls where this page requests plugin assets.
    function destination(base, page) {
      try {
        const address = new URL(base, page);
        if (!["http:", "https:"].includes(address.protocol) ||
            address.username || address.password) {
          return null;
        }
        const url = withoutSlash(address);
        const otherOrigin = address.origin !== page.origin;
        return {
          url,
          otherOrigin,
          http: address.protocol === "http:",
          icons: otherOrigin ? page.origin : url,
          loopback: isLoopback(address.hostname),
          sample: address.protocol + "//192.168.1.20" +
            (address.port ? ":" + address.port : "") + address.pathname.replace(/\/+$/, ""),
        };
      } catch {
        return null;
      }
    }

    function currentDestination() {
      const base = document.querySelector("base[href]")?.getAttribute("href") || "/";
      return destination(base, new URL(window.location.href));
    }

    // Stash's GraphQL client can keep the endpoint it started with, even
    // after a same-origin change to the reverse proxy path.
    const pageServer = currentDestination()?.url;

    // The browser may batch a change and a return to the original base
    // into a single notification. Invalidate those approvals too.
    function changedBase(record, url) {
      if (record.type === "attributes") {
        return record.target.tagName === "BASE" &&
          destination(record.oldValue || "/", new URL(window.location.href))?.url !== url;
      }
      return [...record.addedNodes, ...record.removedNodes].some(node => node.tagName === "BASE");
    }

    // Only literal addresses can be checked; a page cannot look up what a
    // name resolves to.
    function isLoopback(hostname) {
      let host = hostname.toLowerCase();
      if (host.charAt(0) === "[") {
        host = host.slice(1, -1);
      }
      host = host.replace(/\.$/, "");
      return (
        host === "localhost" ||
        /\.localhost$/.test(host) ||
        /^127\.\d+\.\d+\.\d+$/.test(host) ||
        host === "0.0.0.0" ||
        host === "::1" ||
        host === "::" ||
        /^::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}$/.test(host)
      );
    }

    // Whether the text is JSON once its placeholders are filled, so the values
    // must be escaped as JSON string content (a name may hold a quote).
    function isJsonText(text) {
      try {
        JSON.parse(text.replace(PLACEHOLDERS, "x"));
        return true;
      } catch (err) {
        return false;
      }
    }

    // Version 40, byte mode, error correction M. UTF-16 length is a cheap
    // lower bound on UTF-8 bytes, including before JSON escaping.
    const MAX_BYTES = 2331;
    const TOO_LONG = new Error("QR payload exceeds capacity.");

    // Bound the expansion before building it. Values that contain their own
    // placeholders are literal, and a long template can still shrink to fit.
    function fillPlaceholders(text, values) {
      let end = 0;
      let length = 0;
      for (const match of text.matchAll(PLACEHOLDERS)) {
        length += match.index - end + values[match[1]].length;
        if (length > MAX_BYTES) throw TOO_LONG;
        end = match.index + match[0].length;
      }
      if (length + text.length - end > MAX_BYTES) throw TOO_LONG;
      if (!end) return text;
      const json = isJsonText(text);
      return text.replace(PLACEHOLDERS, function (match, name) {
        const value = values[name];
        return json ? JSON.stringify(value).slice(1, -1) : value;
      });
    }

    // https://stashxr.com/setup prefixes compact JSON with its version tag.
    function stashXrPayload(details) {
      return "STASHXR1:" + JSON.stringify(details);
    }

    function payload(format, text, url, apiKey, name) {
      if (format === "PlugVR") {
        // PlugVR wants the key omitted when the server has no login.
        return JSON.stringify({ url, apiKey: apiKey || undefined, name });
      }
      if (format === "StashXR") {
        return stashXrPayload(apiKey ? { url, auth: "apikey", key: apiKey } : { url, auth: "none" });
      }
      return fillPlaceholders(text, { url, apiKey, name });
    }

    // qrcode.js throws a string when the text does not fit in version 40.
    function isTooLong(err) {
      return err === TOO_LONG || (typeof err === "string" && err.indexOf("code length overflow") === 0);
    }

    function qrDataUrl(text) {
      if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) {
        throw TOO_LONG;
      }
      // qrcode.js under a name of its own and already set to UTF-8 (see its
      // first lines), so no other plugin's copy can replace or change it.
      const qrcode = window.PairQrQrcode;
      if (typeof qrcode !== "function") {
        throw new Error("QR library failed to load.");
      }
      const code = qrcode(0, "M");
      code.addData(text);
      code.make();
      // 8 px modules, as before, until the code gets dense; then smaller, so a
      // long text does not draw a huge image on every keystroke. CSS scales it.
      const cellSize = Math.max(
        2,
        Math.min(8, Math.floor(640 / code.getModuleCount()))
      );
      // The encoder defaults to four white modules on each side.
      const dataUrl = code.createDataURL(cellSize);
      if (!dataUrl || dataUrl.indexOf("data:image/gif;base64,") !== 0) {
        throw new Error("QR encoder returned an unexpected image.");
      }
      return dataUrl;
    }

    function qrFor(format, text, url, apiKey, name) {
      if (format === "Custom" && !text) {
        return { message: "Enter text to generate a QR code." };
      }
      try {
        const content = payload(format, text, url, apiKey, name);
        if (!content) {
          return { message: "This server has no login. Enter text besides {apiKey}." };
        }
        return {
          imageUrl: qrDataUrl(content),
        };
      } catch (err) {
        if (isTooLong(err)) {
          return { message: "This text is too long for a QR code." };
        }
        return { error: "Could not draw the QR code." };
      }
    }

    function qrFrame(qr, format) {
      if (qr.imageUrl) {
        return e(
          "div",
          { className: "pair-qr-frame" },
          e("img", {
            // Remove the previous code while the browser decodes its replacement.
            key: qr.imageUrl,
            src: qr.imageUrl,
            alt: format === "Custom" ? "QR code with custom text" : format + " pairing QR code",
          })
        );
      }
      return e(
        "div",
        { className: "pair-qr-frame pair-qr-frame-empty" },
        qr.error
          ? e("div", { className: "alert alert-danger", role: "alert" }, qr.error)
          : e("p", { className: "pair-qr-message", role: "status" }, qr.message)
      );
    }

    // A die showing five, in the text colour.
    function diceIcon() {
      const pips = [
        [5.5, 5.5],
        [10.5, 5.5],
        [8, 8],
        [5.5, 10.5],
        [10.5, 10.5],
      ];
      return e(
        "svg",
        {
          className: "pair-qr-dice-icon",
          viewBox: "0 0 16 16",
          width: 16,
          height: 16,
          "aria-hidden": "true",
          focusable: "false",
        },
        e("rect", {
          x: 1.75,
          y: 1.75,
          width: 12.5,
          height: 12.5,
          rx: 2.5,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.5,
        }),
        pips.map(function (pip) {
          return e("circle", {
            key: pip[0] + "," + pip[1],
            cx: pip[0],
            cy: pip[1],
            r: 1.2,
            fill: "currentColor",
          });
        })
      );
    }

    function loopbackWarning({ url, sample }) {
      return e(
        "div",
        { className: "alert alert-warning pair-qr-warning" },
        e("strong", null, "Other devices can't reach this address."),
        " This code holds ",
        e("code", null, url),
        ", which points to the scanning device itself. Open Stash at its network address, such as ",
        e("code", null, sample),
        ", and generate the code there."
      );
    }

    function keylessNotice() {
      return e(
        "div",
        { className: "alert alert-info pair-qr-notice" },
        e("strong", null, "Stash has no login, so this code has no API key."),
        "Access depends on your Stash and network settings."
      );
    }

    function formatPicker(format, changeFormat, url) {
      return e(
        "div",
        { className: "pair-qr-formats", role: "radiogroup", "aria-label": "QR format" },
        FORMATS.map(function (item) {
          return e(
            "label",
            { key: item.name, className: "pair-qr-option" },
            e("input", {
              type: "radio",
              name: "pair-qr-format",
              value: item.name,
              checked: format === item.name,
              onChange: function () {
                changeFormat(item.name);
              },
            }),
            e(
              "span",
              null,
              e("img", {
                className: "pair-qr-icon",
                src: url + "/plugin/pair-qr/assets/icons/" + item.icon,
                alt: "",
              }),
              item.name
            )
          );
        })
      );
    }

    function nameEditor(name, changeName) {
      return e(
        "div",
        { className: "pair-qr-editor" },
        e("label", { className: "pair-qr-label", htmlFor: "pair-qr-name" }, "Server name"),
        e(
          "div",
          { className: "pair-qr-name-row" },
          e("input", {
            id: "pair-qr-name",
            type: "text",
            className: "form-control pair-qr-name",
            value: name,
            placeholder: fallbackName,
            autoComplete: "off",
            spellCheck: false,
            onChange: function (event) {
              changeName(event.target.value);
            },
          }),
          e(
            "button",
            {
              type: "button",
              className: "btn btn-secondary pair-qr-dice",
              title: "Pick another name",
              "aria-label": "Pick another name",
              onClick: function () {
                changeName(anotherName(codeName(name)));
              },
            },
            diceIcon()
          )
        )
      );
    }

    function textEditor(text, changeText) {
      return e(
        "div",
        { className: "pair-qr-editor" },
        e("label", { className: "pair-qr-label", htmlFor: "pair-qr-text" }, "QR code text"),
        e("textarea", {
          id: "pair-qr-text",
          className: "form-control pair-qr-text",
          value: text,
          rows: 3,
          placeholder: "Enter text or a link",
          spellCheck: false,
          autoComplete: "off",
          autoCapitalize: "off",
          autoCorrect: "off",
          "aria-describedby": "pair-qr-hint",
          onChange: function (event) {
            changeText(event.target.value);
          },
        }),
        e(
          "p",
          { className: "pair-qr-hint", id: "pair-qr-hint" },
          "Use ",
          e("code", null, URL_PLACEHOLDER),
          ", ",
          e("code", null, API_KEY_PLACEHOLDER),
          " or ",
          e("code", null, NAME_PLACEHOLDER),
          " to insert server details."
        )
      );
    }

    // Keep credentials out of page-level drafts. The inputs unmount as soon
    // as the code is shown. Leaving password mode discards the image too.
    function PasswordPairing({ url, username }) {
      const userField = React.useRef(null);
      const passField = React.useRef(null);
      const clearButton = React.useRef(null);
      const [imageUrl, setImageUrl] = React.useState("");
      const [error, setError] = React.useState("");

      React.useEffect(function () {
        if (imageUrl && clearButton.current) {
          clearButton.current.focus();
        }
      }, [imageUrl]);

      function generate() {
        const user = userField.current.value.trim();
        if (!user) {
          setError("Enter your Stash username.");
          userField.current.focus();
          return;
        }
        if (!url) {
          setError("Could not read the server URL.");
          return;
        }
        try {
          // StashXR preserves whitespace and allows an empty password.
          const pass = passField.current.value;
          setImageUrl(qrDataUrl(stashXrPayload({ url, auth: "password", user, pass })));
        } catch (err) {
          setError(isTooLong(err) ? "These details are too long for a QR code." : "Could not draw the QR code.");
        }
      }

      function handleEnter(event) {
        if (event.key === "Enter" && !(event.nativeEvent || event).isComposing) {
          event.preventDefault();
          generate();
        }
      }

      const warning = e(
        "p",
        { className: "pair-qr-hint", id: "pair-qr-password-warning" },
        "Anyone who scans this code can read your username and password."
      );
      if (imageUrl) {
        return e(
          React.Fragment,
          null,
          warning,
          qrFrame({ imageUrl }, "StashXR"),
          e("button", {
            ref: clearButton,
            type: "button",
            className: "btn btn-secondary",
            onClick: function () {
              setImageUrl("");
              setError("");
            },
          }, "Clear code")
        );
      }

      return e(
        React.Fragment,
        null,
        e("div", { className: "pair-qr-editor" },
          e("label", { className: "pair-qr-label", htmlFor: "pair-qr-user" }, "Username"),
          e("input", {
            id: "pair-qr-user",
            ref: userField,
            className: "form-control",
            type: "text",
            autoComplete: "off",
            autoCapitalize: "off",
            spellCheck: false,
            defaultValue: username,
            onKeyDown: handleEnter,
          })
        ),
        e("div", { className: "pair-qr-editor" },
          e("label", { className: "pair-qr-label", htmlFor: "pair-qr-password" }, "Password"),
          e("input", {
            id: "pair-qr-password",
            ref: passField,
            className: "form-control",
            type: "password",
            autoComplete: "off",
            "aria-describedby": "pair-qr-password-warning",
            onKeyDown: handleEnter,
          }),
          warning
        ),
        error ? e("div", { className: "alert alert-danger pair-qr-warning", role: "alert" }, error) : null,
        e("button", { type: "button", className: "btn btn-primary", onClick: generate }, "Generate QR code")
      );
    }

    function qrFooter(hasKey = false) {
      return e(
        "p",
        { className: "pair-qr-hint pair-qr-privacy" },
        hasKey ? "This code includes your API key. Keep it private. " : null,
        "Plugin\u00a0on\u00a0",
        e(
          "a",
          {
            className: "pair-qr-github",
            href: "https://github.com/plugvr-studio/stash-plugins/tree/main/plugins/pair-qr",
            target: "_blank",
            rel: "noopener noreferrer",
            "aria-label": "Pair QR on GitHub (opens in a new tab)",
          },
          "GitHub"
        )
      );
    }

    function CodeOutput({ format, text, url, apiKey, name, keyless }) {
      const qr = React.useMemo(
        () => qrFor(format, text, url, apiKey, codeName(name)),
        [format, text, url, apiKey, name]
      );
      return e(
        React.Fragment,
        null,
        keyless && qr.imageUrl ? keylessNotice() : null,
        qrFrame(qr, format),
        qrFooter(!!apiKey && !!qr.imageUrl)
      );
    }

    // Mount the encoder or password inputs only after approval. Keying this
    // component to the reviewed choices drops approval before the next render.
    function Approval({ destination, custom, children }) {
      const [approved, setApproved] = React.useState(false);
      return e(
        React.Fragment,
        null,
        e("div", { className: "alert alert-warning pair-qr-warning" },
          destination.http ? "HTTP can expose credentials in transit. Prefer HTTPS. " : null,
          destination.otherOrigin
            ? "This server has a different origin from this page. Verify it before sharing credentials. "
            : null,
          custom
            ? "Check the entire template. Anyone who scans this code can read your API key. Opening a link can put the key in logs."
            : null
        ),
        e("button", {
          type: "button",
          className: approved ? "btn btn-secondary" : "btn btn-primary",
          onClick: () => setApproved(!approved),
        }, approved ? "Cancel approval" : custom ? "Include API key" : "Allow pairing"),
        approved ? children : null
      );
    }

    function methodPicker(method, setMethod) {
      return e("div", { className: "pair-qr-login" },
        e("label", { className: "pair-qr-label", htmlFor: "pair-qr-method" }, "Sign in with"),
        e("select", {
          id: "pair-qr-method",
          className: "form-control",
          value: method,
          onChange: event => setMethod(event.target.value),
        },
          e("option", { value: "apikey" }, "API key"),
          e("option", { value: "password" }, "Password")
        )
      );
    }

    function PairQrPanel({ server, credentials, retry }) {
      const [choice, setChoice] = React.useState(null);
      const configured = credentials.defaultFormat ?? lastDefault;
      // Resolve before rendering the code. A choice made while loading wins.
      const remembered = configured === lastDefault ? selectedFormat : null;
      const format = choice ?? remembered ?? (credentials.loading ? null : configured);
      React.useLayoutEffect(() => {
        lastDefault = configured;
        selectedFormat = format;
      }, [configured, format]);
      const [text, setText] = React.useState(editedText);
      const [name, setName] = React.useState(editedName);
      const [method, setMethod] = React.useState("apikey");
      const url = server?.url;
      const custom = format === "Custom";
      const usesName = format === "PlugVR" || (custom && text.includes(NAME_PLACEHOLDER));
      const usesUrl = !custom || text.includes(URL_PLACEHOLDER);
      const usesKey = !custom || text.includes(API_KEY_PLACEHOLDER);
      const canChoose = format === "StashXR" && !!url && !!credentials.username;
      const password = canChoose && method === "password";

      function changeFormat(value) {
        setMethod("apikey");
        setChoice(value);
      }

      function changeText(value) {
        editedText = value;
        setText(value);
      }

      function changeName(value) {
        editedName = value;
        setName(value);
      }

      function output() {
        if ((usesUrl || usesKey) && !server) {
          return qrFrame({ error: "Use a valid HTTP or HTTPS Stash address without embedded credentials." });
        }
        if (usesKey) {
          if (credentials.loading) return qrFrame({ message: "Loading settings…" });
          if (credentials.error) {
            return e(React.Fragment, null,
              e("div", { className: "alert alert-danger", role: "alert" }, credentials.error),
              retry && useConfigurationQuery
                ? e("button", { type: "button", className: "btn btn-primary", onClick: retry }, "Retry")
                : null
            );
          }
          if (credentials.username && !credentials.apiKey && !password) {
            return qrFrame({ message: canChoose
              ? "Stash has no API key yet. Choose Password above or generate an API key in Security."
              : NO_KEY_MESSAGE });
          }
        }
        const apiKey = usesKey ? credentials.apiKey : "";
        const content = password
          ? e(PasswordPairing, { key: JSON.stringify([url, credentials.username]), url, username: credentials.username })
          : e(CodeOutput, { format, text, url, apiKey, name, keyless: usesKey && !credentials.username });
        if ((password || apiKey) && (custom || server.http || server.otherOrigin)) {
          return e(Approval, {
            key: JSON.stringify([url, format, method, custom && text, custom && name]),
            destination: server,
            custom,
          }, content);
        }
        return content;
      }

      return e(
        "div",
        { className: "pair-qr-panel" },
        formatPicker(format, changeFormat, server?.icons || window.location.origin),
        custom ? textEditor(text, changeText) : null,
        usesName ? nameEditor(name, changeName) : null,
        (usesUrl || usesKey) && url
          ? e("div", { className: "pair-qr-hint", style: { overflowWrap: "anywhere" } },
              custom ? "Stash server " : "Pair with ", e("code", null, url))
          : null,
        usesUrl && server?.loopback ? loopbackWarning(server) : null,
        canChoose ? methodPicker(method, setMethod) : null,
        output(),
        password ? qrFooter() : null
      );
    }

    function SettingsPanel({ server, retry }) {
      const credentials = useCurrentSettings();
      // A late query result may render before the base observer runs.
      if (currentDestination()?.url !== server.url) return null;
      return e(PairQrPanel, { server, credentials, retry });
    }

    function PairQrSession() {
      const [attempt, setAttempt] = React.useState(0);
      const server = currentDestination();
      const url = server?.url;
      function retry() {
        setAttempt(value => value + 1);
      }
      React.useLayoutEffect(function () {
        if (!window.MutationObserver) return;
        const observer = new MutationObserver(records => {
          if (currentDestination()?.url !== url || records.some(record => changedBase(record, url))) {
            retry();
          }
        });
        observer.observe(document.head, {
          childList: true, subtree: true, attributeOldValue: true, attributeFilter: ["href"],
        });
        return () => observer.disconnect();
      }, [url]);

      // Unmount the request, password fields, image and approvals together.
      // Returning to the original address always mounts a fresh query.
      if (!server || server.url !== pageServer) {
        return e(PairQrPanel, {
          server,
          credentials: { error: "The Stash address changed. Reload the intended server page to pair." },
        });
      }
      return e(SettingsPanel, { key: attempt, server, retry });
    }

    function PlainDialog(props) {
      return e(
        "div",
        { className: "pair-qr-fallback", role: "dialog", "aria-label": "Pair QR" },
        e(PairQrSession),
        e(
          "button",
          {
            type: "button",
            className: "btn btn-secondary",
            onClick: function () {
              if (typeof props.onHide === "function") {
                props.onHide();
              }
            },
          },
          "Close"
        )
      );
    }

    function PairQrModal(props) {
      const Modal = bootstrap("Modal");
      const Header = Modal && pluginComponent(Modal, "Header");
      const Title = Modal && pluginComponent(Modal, "Title");
      const Body = Modal && pluginComponent(Modal, "Body");
      if (!Modal || !Header || !Title || !Body) {
        return e(PlainDialog, { onHide: props.onHide });
      }

      return e(
        Modal,
        {
          show: props.show,
          onHide: props.onHide,
          dialogClassName: "pair-qr-modal",
        },
        e(Header, { closeButton: true }, e(Title, null, "Pair QR")),
        e(Body, { className: "pair-qr-body" }, e(PairQrSession))
      );
    }

    function PairQrRow() {
      const [open, setOpen] = React.useState(false);
      const Button = bootstrap("Button");

      function show() {
        setOpen(true);
      }

      function hide() {
        setOpen(false);
      }

      const button = Button
        ? e(
            Button,
            {
              type: "button",
              onClick: show,
            },
            "Show QR code"
          )
        : e(
            "button",
            { type: "button", className: "btn btn-primary", onClick: show },
            "Show QR code"
          );
      const modal = open
        ? e(PluginBoundary, { label: "Pair QR dialog" }, e(PairQrModal, {
            show: true,
            onHide: hide,
          }))
        : null;

      return e(
        React.Fragment,
        null,
        settingRow(
          "pair-qr",
          "Pair QR",
          "Pair PlugVR or StashXR with this server, or make a QR code from custom text.",
          button
        ),
        modal
      );
    }

    // Stash calls the component as (props, legacyContext) and appends the
    // rendered element. It does not catch exceptions; a throw blanks every
    // NumberSetting, which takes down the settings page.
    PluginApi.patch.after("NumberSetting", function () {
      let result;
      try {
        result = arguments.length ? arguments[arguments.length - 1] : null;
        const props = arguments[0];
        if (!props || props.id !== "maxSessionAge") {
          return result;
        }
        return e(
          React.Fragment,
          null,
          e(PluginBoundary, { label: "Pair QR" }, e(PairQrRow)),
          result
        );
      } catch (err) {
        console.error("Pair QR left the setting unchanged.", err);
        return result;
      }
    });
  }
})();
