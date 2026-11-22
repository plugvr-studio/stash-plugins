(function () {
  "use strict";

  try {
    load();
  } catch (err) {
    console.error("Reset resume time failed to load.", err);
  }

  function load() {
    const PluginApi = window.PluginApi;
    if (
      !PluginApi ||
      !PluginApi.React ||
      typeof PluginApi.React.createElement !== "function" ||
      typeof PluginApi.React.Component !== "function" ||
      !PluginApi.patch ||
      typeof PluginApi.patch.before !== "function"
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

    const MUTATIONS_QUERY = `
      query ResetResumeMutations {
        __schema {
          mutationType {
            fields {
              name
              args {
                name
              }
            }
          }
        }
      }
    `;

    const RESUMED_SCENES_QUERY = `
      query ResetResumeScenes {
        findScenes(
          scene_filter: { resume_time: { value: 0, modifier: GREATER_THAN } }
          filter: { per_page: -1 }
        ) {
          scenes {
            id
          }
        }
      }
    `;

    // Scenes reset per request. Each is its own small write in Stash, and a
    // request that fails stops the run, so a failure leaves few scenes unknown.
    const BATCH_SIZE = 50;

    const CONFIRM_QUESTION = "Reset Resume Time?";
    const CONFIRM_EFFECT = "Confirming will reset resume time to 0 for every scene.";
    const CONFIRM_KEPT = "Play Count and Play Duration are kept.";
    const CONFIRM_WARNING = "This cannot be undone.";

    // Colours as Pair QR's stylesheet has them: a theme's own when it sets
    // them, else Stash's dark theme.
    function reportNote() {
      return e(
        "div",
        {
          style: {
            marginTop: "0.65rem",
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--bs-border-color, #394b59)",
            borderRadius: "0.25rem",
            background: "rgba(255, 255, 255, 0.04)",
            color: "var(--bs-secondary-color, #bfccd6)",
            fontSize: "0.8rem",
            fontWeight: 400,
            lineHeight: 1.4,
          },
        },
        "If you think this is a problem with the plugin, please report it to the developer on ",
        e(
          "a",
          {
            href: CONTACT_URL,
            target: "_blank",
            rel: "noopener noreferrer",
            style: {
              color: "var(--bs-link-color, #48aff0)",
              fontWeight: 600,
              textDecoration: "underline",
            },
          },
          "GitHub"
        ),
        "."
      );
    }

    function errorWithReport(text) {
      return e(
        "div",
        null,
        e("span", { className: "text-danger" }, sentence(text)),
        reportNote()
      );
    }

    // Stash's own GraphQL client: it finds the server behind a proxy at a path,
    // and its cache is what the rest of the UI reads.
    function stashClient() {
      const utils = PluginApi.utils;
      const service = utils && utils.StashService;
      const client =
        service && typeof service.getClient === "function" ? service.getClient() : null;
      const apollo = PluginApi.libraries && PluginApi.libraries.Apollo;
      const gql = apollo && apollo.gql;
      if (
        !client ||
        typeof client.query !== "function" ||
        typeof client.mutate !== "function" ||
        typeof gql !== "function"
      ) {
        throw new Error("Stash's GraphQL client is not available to plugins.");
      }
      return { client: client, gql: gql };
    }

    function query(stash, text) {
      return stash.client
        .query({ query: stash.gql(text), fetchPolicy: "no-cache" })
        .then(function (result) {
          return result && result.data;
        });
    }

    async function checkCompatibility() {
      const data = await query(stashClient(), MUTATIONS_QUERY);
      const fields =
        data &&
        data.__schema &&
        data.__schema.mutationType &&
        data.__schema.mutationType.fields;
      const reset = (Array.isArray(fields) ? fields : []).filter(function (field) {
        return field && field.name === "sceneResetActivity";
      })[0];
      const args = (reset && Array.isArray(reset.args) ? reset.args : []).map(
        function (arg) {
          return arg && arg.name;
        }
      );
      if (args.indexOf("reset_resume") < 0 || args.indexOf("reset_duration") < 0) {
        throw new Error(
          "Stash does not provide sceneResetActivity, which came in v0.27.0."
        );
      }
    }

    async function resumedSceneIds(stash) {
      const data = await query(stash, RESUMED_SCENES_QUERY);
      const scenes = data && data.findScenes && data.findScenes.scenes;
      if (!Array.isArray(scenes)) {
        throw new Error("Stash did not return the list of scenes.");
      }
      return scenes
        .map(function (scene) {
          return scene && scene.id;
        })
        .filter(function (id) {
          return typeof id === "string" && id !== "";
        });
    }

    // One request that resets every scene in ids: s0, s1, ... are aliases of
    // sceneResetActivity. Play Duration is left as it is.
    function resetBatchMutation(count) {
      const variables = [];
      const fields = [];
      for (let i = 0; i < count; i += 1) {
        variables.push("$id" + i + ": ID!");
        fields.push(
          "s" + i + ": sceneResetActivity(id: $id" + i +
            ", reset_resume: true, reset_duration: false)"
        );
      }
      return (
        "mutation ResetResumeBatch(" + variables.join(", ") + ") {\n" +
        fields.join("\n") +
        "\n}"
      );
    }

    async function resetBatch(stash, ids) {
      const variables = {};
      ids.forEach(function (id, i) {
        variables["id" + i] = id;
      });
      const result = await stash.client.mutate({
        mutation: stash.gql(resetBatchMutation(ids.length)),
        variables: variables,
        fetchPolicy: "no-cache",
      });
      const data = result && result.data;
      const failed = ids.filter(function (id, i) {
        return !data || data["s" + i] !== true;
      });
      if (failed.length) {
        throw new Error(
          "Stash did not confirm the reset of " + sceneCountLabel(failed.length) + "."
        );
      }
    }

    // The scenes' resume times as the rest of the UI has them cached, and the
    // cached scene lists, which may filter or sort by resume time: dropped, so
    // they are read again from Stash when next shown.
    function refreshCache(stash, ids) {
      try {
        const cache = stash.client.cache;
        if (!cache || typeof cache.evict !== "function") {
          return;
        }
        ids.forEach(function (id) {
          cache.evict({
            id: cache.identify({ __typename: "Scene", id: id }),
            fieldName: "resume_time",
          });
        });
        cache.evict({ id: "ROOT_QUERY", fieldName: "findScenes" });
        cache.gc();
      } catch (err) {
        console.error("Reset resume time could not refresh Stash's cache.", err);
      }
    }

    // Resets every scene with a resume time, BATCH_SIZE at a time, and reports
    // progress as (done, total). When a batch fails it throws an Error with
    // done and total set; resetting is idempotent, so running it again
    // finishes the rest.
    async function resetAll(onProgress) {
      const stash = stashClient();
      const ids = await resumedSceneIds(stash);
      let done = 0;
      let attempted = [];
      try {
        for (let start = 0; start < ids.length; start += BATCH_SIZE) {
          const batch = ids.slice(start, start + BATCH_SIZE);
          attempted = attempted.concat(batch);
          await resetBatch(stash, batch);
          done += batch.length;
          onProgress(done, ids.length);
        }
      } catch (err) {
        const stopped = new Error(errorText(err, "Stash returned an error."));
        stopped.done = done;
        stopped.total = ids.length;
        throw stopped;
      } finally {
        refreshCache(stash, attempted);
      }
      return ids.length;
    }

    function sceneCountLabel(count) {
      return count === 1 ? "1 scene" : count + " scenes";
    }

    function sentence(text) {
      return /[.!?…]$/.test(text) ? text : text + ".";
    }

    // What the row says when resetAll fails. Scenes reset before a failed
    // batch stay reset, so the text says how far it got.
    function failureText(err) {
      const text = errorText(err, "Stash returned an error.");
      const cause = sentence(text.charAt(0).toUpperCase() + text.slice(1));
      if (err && typeof err.done === "number" && err.done > 0) {
        return (
          "Reset stopped after " + err.done + " of " + sceneCountLabel(err.total) +
          ". " + cause + " Select Reset again to reset the rest."
        );
      }
      return "Reset failed. " + cause;
    }

    function ResetResumeRow() {
      // checking, ready, working, done, incompatible, failed
      const [state, setState] = React.useState("checking");
      const [message, setMessage] = React.useState("");
      const [confirming, setConfirming] = React.useState(false);

      function show(nextState, nextMessage) {
        if (nextMessage !== undefined) {
          setMessage(nextMessage);
        }
        setState(nextState);
      }

      React.useEffect(function () {
        let cancelled = false;
        checkCompatibility().then(
          function () {
            if (!cancelled) {
              show("ready");
            }
          },
          function (err) {
            if (!cancelled) {
              show("incompatible", errorText(err, ""));
            }
          }
        );
        return function () {
          cancelled = true;
        };
      }, []);

      function openConfirm() {
        setConfirming(true);
      }

      function closeConfirm() {
        setConfirming(false);
      }

      async function onReset() {
        closeConfirm();
        show("working", "Finding scenes with a resume time…");
        try {
          await checkCompatibility();
        } catch (err) {
          show("incompatible", errorText(err, ""));
          return;
        }
        try {
          const count = await resetAll(function (done, total) {
            show("working", "Reset " + done + " of " + sceneCountLabel(total) + "…");
          });
          show("done", "Resume Time reset on " + sceneCountLabel(count) + ".");
        } catch (err) {
          show("failed", failureText(err));
        }
      }

      // onReset catches its own failures and shows them in the row.
      function button(className, label, onClick, disabled) {
        return e(
          "button",
          {
            type: "button",
            className: "btn " + className,
            onClick: onClick || undefined,
            disabled: disabled,
          },
          label
        );
      }

      let subHeading;
      let actions;
      if (state === "incompatible") {
        subHeading = errorWithReport(
          "This extension is not compatible with this Stash version, or the Stash instance or database is not responding as expected. Nothing was changed." +
            (message ? " " + message : "")
        );
        actions = button("btn-danger", "Reset", null, true);
      } else {
        if (state === "done") {
          subHeading = e("span", { className: "text-success" }, message);
        } else if (state === "failed") {
          subHeading = errorWithReport(message);
        } else if (state === "working" && message) {
          subHeading = message;
        } else {
          subHeading = "Set Resume Time to 0 for every scene.";
        }
        actions = button(
          "btn-danger",
          state === "checking"
            ? "Checking…"
            : state === "working"
              ? "Resetting…"
              : "Reset",
          openConfirm,
          state === "checking" || state === "working" || confirming
        );
      }

      function confirmDialog() {
        const cancelButton = button("btn-secondary", "Cancel", closeConfirm);
        const resetButton = button("btn-danger", "Reset", onReset);
        const message = e("p", { style: { margin: "0 0 0.75rem" } }, CONFIRM_EFFECT);
        const details = e(
          "ul",
          { style: { margin: 0, paddingLeft: "1.25rem" } },
          e("li", null, CONFIRM_KEPT),
          e(
            "li",
            { className: "text-danger", style: { fontWeight: 600, marginTop: "0.35rem" } },
            CONFIRM_WARNING
          )
        );
        const Modal = bootstrap("Modal");
        const Header = Modal && pluginComponent(Modal, "Header");
        const Title = Modal && pluginComponent(Modal, "Title");
        const Body = Modal && pluginComponent(Modal, "Body");
        const Footer = Modal && pluginComponent(Modal, "Footer");
        if (!Modal || !Header || !Title || !Body || !Footer) {
          return e(
            "div",
            { role: "dialog", "aria-label": CONFIRM_QUESTION },
            e("p", { style: { margin: "0 0 0.75rem" } }, CONFIRM_QUESTION),
            message,
            details,
            e(
              "div",
              { className: "d-flex", style: { gap: "0.5rem" } },
              cancelButton,
              resetButton
            )
          );
        }
        return e(
          Modal,
          { show: true, onHide: closeConfirm },
          e(Header, { closeButton: true }, e(Title, null, CONFIRM_QUESTION)),
          e(Body, null, message, details),
          e(Footer, null, cancelButton, resetButton)
        );
      }

      return e(
        React.Fragment,
        null,
        settingRow("reset-resume", "Reset resume time", subHeading, actions),
        confirming ? confirmDialog() : null
      );
    }

    function linksTo(children, path) {
      let found = false;
      if (!React.Children || typeof React.Children.forEach !== "function") {
        return false;
      }
      React.Children.forEach(children, function (child) {
        const heading = child && child.props && child.props.heading;
        if (heading && heading.props && heading.props.to === path) {
          found = true;
        }
      });
      return found;
    }

    // Stash does not catch patch exceptions. This before hook must return the
    // original arguments when it fails, or the tools section disappears.
    PluginApi.patch.before("SettingsToolsSection", function () {
      const args = Array.prototype.slice.call(arguments);
      try {
        const props = args[0];
        if (!props || !linksTo(props.children, "/sceneFilenameParser")) {
          return args;
        }
        const children = e(
          React.Fragment,
          null,
          props.children,
          e(PluginBoundary, { label: "Reset resume time" }, e(ResetResumeRow))
        );
        args[0] = Object.assign({}, props, { children: children });
        return args;
      } catch (err) {
        console.error("Reset resume time left Settings tools unchanged.", err);
        return args;
      }
    });
  }
})();
