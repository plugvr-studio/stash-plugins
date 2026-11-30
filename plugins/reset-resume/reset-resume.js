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

    const SCENE_IDS_QUERY = `
      query ResetResumeScenes($scene_filter: SceneFilterType) {
        findScenes(scene_filter: $scene_filter, filter: { per_page: -1 }) {
          scenes {
            id
          }
        }
      }
    `;

    const SCENE_COUNT_QUERY = `
      query ResetResumeCount($scene_filter: SceneFilterType) {
        findScenes(scene_filter: $scene_filter, filter: { per_page: 1 }) {
          count
        }
      }
    `;

    // Scenes reset per request. Each is its own small write in Stash, and a
    // request that fails stops the run, so a failure leaves few scenes unknown.
    const BATCH_SIZE = 50;

    // Wait after the last change in the dialog before counting the scenes.
    const COUNT_DELAY_MS = 250;

    const DIALOG_TITLE = "Reset Resume Time";
    const CONFIRM_KEPT = "Play Count and Play Duration are kept.";
    const CONFIRM_WARNING = "This cannot be undone.";

    // Which scenes a reset covers. mode is "all" or "tags"; tags are the tags
    // Stash's TagSelect returned ({ id, name, ... }).
    const DEFAULT_SCOPE = { mode: "all", tags: [], matchAll: false, subTags: true };

    function isTagScope(scope) {
      return scope.mode === "tags";
    }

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

    function query(stash, text, variables) {
      return stash.client
        .query({ query: stash.gql(text), variables: variables, fetchPolicy: "no-cache" })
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

    function tagIds(scope) {
      return scope.tags
        .map(function (tag) {
          return tag && tag.id;
        })
        .filter(function (id) {
          return (typeof id === "string" && id !== "") || typeof id === "number";
        })
        .map(String);
    }

    // The scenes in scope that have a resume time, as a SceneFilterType. Stash
    // ignores a tag criterion with no tags and returns every scene, so a tag
    // scope without tags is an error here, never a reset of every scene.
    function sceneFilter(scope) {
      const filter = { resume_time: { value: 0, modifier: "GREATER_THAN" } };
      if (isTagScope(scope)) {
        const ids = tagIds(scope);
        if (!ids.length) {
          throw new Error("No tag is chosen.");
        }
        filter.tags = {
          value: ids,
          modifier: scope.matchAll && ids.length > 1 ? "INCLUDES_ALL" : "INCLUDES",
          depth: scope.subTags ? -1 : 0,
        };
      }
      return filter;
    }

    async function sceneIds(stash, scope) {
      const data = await query(stash, SCENE_IDS_QUERY, { scene_filter: sceneFilter(scope) });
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

    async function countScenes(scope) {
      const data = await query(stashClient(), SCENE_COUNT_QUERY, {
        scene_filter: sceneFilter(scope),
      });
      const count = data && data.findScenes && data.findScenes.count;
      if (typeof count !== "number") {
        throw new Error("Stash did not return the number of scenes.");
      }
      return count;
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

    // Resets every scene in scope with a resume time, BATCH_SIZE at a time,
    // and reports progress as (done, total). When a batch fails it throws an
    // Error with done and total set; resetting is idempotent, so running it
    // again finishes the rest.
    async function resetScenes(scope, onProgress) {
      const stash = stashClient();
      const ids = await sceneIds(stash, scope);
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

    // Which scenes a tag scope covers, after "scenes": "tagged Virtual
    // Reality", "tagged VR or 3D", "tagged VR, 3D and 180°"; past three tags,
    // "with any of 5 tags" or "with all 5 tags".
    function tagsPhrase(scope) {
      const names = scope.tags.map(function (tag) {
        return (tag && tag.name) || "?";
      });
      if (names.length > 3) {
        return scope.matchAll
          ? "with all " + names.length + " tags"
          : "with any of " + names.length + " tags";
      }
      if (names.length < 2) {
        return "tagged " + names.join("");
      }
      const word = scope.matchAll ? " and " : " or ";
      return "tagged " + names.slice(0, -1).join(", ") + word + names[names.length - 1];
    }

    function doneText(scope, count) {
      return (
        "Resume Time reset on " + sceneCountLabel(count) +
        (isTagScope(scope) ? " " + tagsPhrase(scope) : "") + "."
      );
    }

    // What the row says when resetScenes fails. Scenes reset before a failed
    // batch stay reset, so the text says how far it got.
    function failureText(err) {
      const text = errorText(err, "Stash returned an error.");
      const cause = sentence(text.charAt(0).toUpperCase() + text.slice(1));
      if (err && typeof err.done === "number" && err.done > 0) {
        return (
          "Reset stopped after " + err.done + " of " + sceneCountLabel(err.total) +
          ". " + cause + " Run the reset again with the same choice to reset the rest."
        );
      }
      return "Reset failed. " + cause;
    }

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

    // A Bootstrap radio button or checkbox with its label.
    function choice(type, name, id, label, checked, onChange, extra) {
      const options = extra || {};
      return e(
        "div",
        { className: "form-check" + (options.inline ? " form-check-inline" : "") },
        e("input", {
          className: "form-check-input",
          type: type,
          name: name,
          id: id,
          checked: checked,
          disabled: options.disabled,
          onChange: function (event) {
            onChange(event.target.checked);
          },
        }),
        e("label", { className: "form-check-label", htmlFor: id }, label)
      );
    }

    // The number of scenes the reset will change, counted again a moment
    // after each change. { state: "none" | "counting" | "ready" | "failed" }.
    // A count is kept with the choice it was made for, so a changed choice
    // shows "counting" at once, never the previous choice's number.
    function useSceneCount(scope) {
      const tagKey = tagIds(scope).join(",");
      const key = [scope.mode, tagKey, scope.matchAll, scope.subTags].join("|");
      const [count, setCount] = React.useState({ key: "" });
      React.useEffect(
        function () {
          if (isTagScope(scope) && !tagKey) {
            return undefined;
          }
          let cancelled = false;
          const timer = setTimeout(function () {
            countScenes(scope).then(
              function (value) {
                if (!cancelled) {
                  setCount({ key: key, state: "ready", value: value });
                }
              },
              function (err) {
                if (!cancelled) {
                  setCount({ key: key, state: "failed", message: errorText(err, "") });
                }
              }
            );
          }, COUNT_DELAY_MS);
          return function () {
            cancelled = true;
            clearTimeout(timer);
          };
        },
        // scope is a new object on every change; key is what it holds.
        [key]
      );
      if (isTagScope(scope) && !tagKey) {
        return { state: "none" };
      }
      return count.key === key ? count : { state: "counting" };
    }

    const MUTED = "var(--bs-secondary-color, #bfccd6)";

    function capitalised(text) {
      return text.charAt(0).toUpperCase() + text.slice(1);
    }

    // The panel above the Reset button: the number of scenes the reset will
    // change, large, and what it covers. Always two lines of text, so the
    // dialog keeps its height while the number is counted again.
    function summaryPanel(scope, count) {
      const covered = isTagScope(scope) && tagIds(scope).length
        ? capitalised(tagsPhrase(scope)) + ", with a resume time"
        : "Every scene with a resume time";
      let number = "";
      let title = "";
      let detail = covered;
      let titleClass;
      if (count.state === "none") {
        number = "–";
        title = "Choose at least one tag";
        detail = "The scenes are counted when a tag is chosen.";
      } else if (count.state === "counting") {
        number = "…";
        title = "Counting scenes…";
      } else if (count.state === "failed") {
        number = "?";
        title = "Could not count the scenes";
        titleClass = "text-danger";
        detail = sentence(count.message || "Stash returned an error.");
      } else if (count.value === 0) {
        number = "0";
        title = "Nothing to reset";
        detail = isTagScope(scope)
          ? "No scene " + tagsPhrase(scope) + " has a resume time."
          : "No scene has a resume time.";
      } else {
        number = count.value.toLocaleString();
        title = count.value === 1 ? "scene will be reset to 0" : "scenes will be reset to 0";
      }
      const settled = count.state === "ready" && count.value > 0;
      return e(
        "div",
        {
          className: "reset-resume-summary",
          role: "status",
          style: {
            display: "flex",
            alignItems: "center",
            gap: "1rem",
            margin: "1rem 0 0.85rem",
            padding: "0.75rem 1rem",
            border: "1px solid var(--bs-border-color, #394b59)",
            borderRadius: "0.375rem",
            background: "rgba(0, 0, 0, 0.18)",
          },
        },
        e(
          "div",
          {
            style: {
              minWidth: "2.5rem",
              textAlign: "center",
              fontSize: "2rem",
              fontWeight: 600,
              lineHeight: 1,
              fontVariantNumeric: "tabular-nums",
              color: settled ? "inherit" : MUTED,
            },
          },
          number
        ),
        e(
          "div",
          { style: { minWidth: 0 } },
          e("div", { className: titleClass, style: { fontWeight: 500 } }, title),
          e(
            "div",
            { style: { marginTop: "0.15rem", fontSize: "0.8125rem", color: MUTED } },
            detail
          )
        )
      );
    }

    // Small line icons in the text colour: a tick and a warning triangle.
    function icon(kind) {
      const shapes =
        kind === "tick"
          ? [e("polyline", { key: "t", points: "3,8.5 6.5,12 13,4.5" })]
          : [
              e("path", { key: "t", d: "M8 1.75 L14.75 13.75 H1.25 Z" }),
              e("line", { key: "l", x1: 8, y1: 6.25, x2: 8, y2: 9.25 }),
              e("line", { key: "d", x1: 8, y1: 11.5, x2: 8, y2: 11.6 }),
            ];
      return e(
        "svg",
        {
          viewBox: "0 0 16 16",
          width: 14,
          height: 14,
          "aria-hidden": true,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.75,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          style: { flex: "none" },
        },
        shapes
      );
    }

    function notes() {
      const line = { display: "flex", alignItems: "center", gap: "0.5rem" };
      return e(
        "div",
        { style: { fontSize: "0.875rem" } },
        e("div", { style: Object.assign({ color: MUTED }, line) }, icon("tick"), CONFIRM_KEPT),
        e(
          "div",
          {
            className: "text-danger",
            style: Object.assign({ fontWeight: 600, marginTop: "0.3rem" }, line),
          },
          icon("warning"),
          CONFIRM_WARNING
        )
      );
    }

    // The dialog that opens from the settings row: which scenes to reset, how
    // many that is, and the Reset button. initialScope is the last choice;
    // onCancel and onReset are given the choice the dialog ends with.
    function ResetDialog(props) {
      const [scope, setScope] = React.useState(props.initialScope);
      const count = useSceneCount(scope);
      const TagSelect = pluginComponent(PluginApi.components, "TagSelect");

      function update(changes) {
        setScope(function (current) {
          return Object.assign({}, current, changes);
        });
      }

      const tagOptions = isTagScope(scope) && TagSelect
        ? e(
            "div",
            { style: { margin: "0.5rem 0 0 1.5rem" } },
            e(TagSelect, {
              isMulti: true,
              creatable: false,
              // Stash's dialog body scrolls and would clip the menu; Stash's
              // own dialogs show it above the page the same way.
              menuPortalTarget: document.body,
              values: scope.tags,
              onSelect: function (items) {
                update({ tags: Array.isArray(items) ? items : [] });
              },
            }),
            scope.tags.length > 1
              ? e(
                  "div",
                  { style: { marginTop: "0.5rem" } },
                  choice("radio", "reset-resume-match", "reset-resume-match-any",
                    "Any of these tags", !scope.matchAll,
                    function () { update({ matchAll: false }); }, { inline: true }),
                  choice("radio", "reset-resume-match", "reset-resume-match-all",
                    "All of these tags", scope.matchAll,
                    function () { update({ matchAll: true }); }, { inline: true })
                )
              : null,
            e(
              "div",
              { style: { marginTop: "0.5rem" } },
              choice("checkbox", "reset-resume-sub-tags", "reset-resume-sub-tags",
                "Include sub-tags", scope.subTags,
                function (checked) { update({ subTags: checked }); })
            )
          )
        : null;

      const body = e(
        React.Fragment,
        null,
        e("p", { style: { margin: "0 0 0.5rem" } }, "Set Resume Time to 0 for:"),
        choice("radio", "reset-resume-scope", "reset-resume-scope-all", "All scenes",
          !isTagScope(scope), function () { update({ mode: "all" }); }),
        choice("radio", "reset-resume-scope", "reset-resume-scope-tags",
          TagSelect ? "Scenes with tags" : "Scenes with tags (Stash's tag picker is not available here)",
          isTagScope(scope), function () { update({ mode: "tags" }); },
          { disabled: !TagSelect }),
        tagOptions,
        summaryPanel(scope, count),
        notes()
      );

      const canReset =
        !(isTagScope(scope) && !tagIds(scope).length) &&
        !(count.state === "ready" && count.value === 0);
      function cancel() {
        props.onCancel(scope);
      }

      const cancelButton = button("btn-secondary", "Cancel", cancel);
      const resetButton = button(
        "btn-danger",
        "Reset",
        function () {
          props.onReset(scope);
        },
        !canReset
      );

      const Modal = bootstrap("Modal");
      const Header = Modal && pluginComponent(Modal, "Header");
      const Title = Modal && pluginComponent(Modal, "Title");
      const Body = Modal && pluginComponent(Modal, "Body");
      const Footer = Modal && pluginComponent(Modal, "Footer");
      if (!Modal || !Header || !Title || !Body || !Footer) {
        return e(
          "div",
          { role: "dialog", "aria-label": DIALOG_TITLE },
          e("p", { style: { margin: "0 0 0.75rem", fontWeight: 600 } }, DIALOG_TITLE),
          body,
          e(
            "div",
            { className: "d-flex", style: { gap: "0.5rem", marginTop: "0.75rem" } },
            cancelButton,
            resetButton
          )
        );
      }
      return e(
        Modal,
        { show: true, onHide: cancel },
        e(Header, { closeButton: true }, e(Title, null, DIALOG_TITLE)),
        e(Body, null, body),
        e(Footer, null, cancelButton, resetButton)
      );
    }

    function ResetResumeRow() {
      // checking, ready, working, done, incompatible, failed
      const [state, setState] = React.useState("checking");
      const [message, setMessage] = React.useState("");
      const [dialogOpen, setDialogOpen] = React.useState(false);
      // The last choice in the dialog, offered again when it next opens.
      const [scope, setScope] = React.useState(DEFAULT_SCOPE);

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

      function openDialog() {
        setDialogOpen(true);
      }

      function closeDialog() {
        setDialogOpen(false);
      }

      function onCancel(chosen) {
        setScope(chosen);
        closeDialog();
      }

      // Catches its own failures and shows them in the row.
      async function onReset(chosen) {
        closeDialog();
        setScope(chosen);
        show("working", "Finding scenes to reset…");
        try {
          await checkCompatibility();
        } catch (err) {
          show("incompatible", errorText(err, ""));
          return;
        }
        try {
          const count = await resetScenes(chosen, function (done, total) {
            show("working", "Reset " + done + " of " + sceneCountLabel(total) + "…");
          });
          show("done", doneText(chosen, count));
        } catch (err) {
          show("failed", failureText(err));
        }
      }

      const label = "Choose scenes…";
      let subHeading;
      let actions;
      if (state === "incompatible") {
        subHeading = errorWithReport(
          "This extension is not compatible with this Stash version, or the Stash instance or database is not responding as expected. Nothing was changed." +
            (message ? " " + message : "")
        );
        actions = button("btn-secondary", label, null, true);
      } else {
        if (state === "done") {
          subHeading = e("span", { className: "text-success" }, message);
        } else if (state === "failed") {
          subHeading = errorWithReport(message);
        } else if (state === "working" && message) {
          subHeading = message;
        } else {
          subHeading = "Set Resume Time to 0 for every scene, or for scenes with chosen tags.";
        }
        actions = button(
          "btn-secondary",
          state === "checking" ? "Checking…" : state === "working" ? "Resetting…" : label,
          openDialog,
          state === "checking" || state === "working" || dialogOpen
        );
      }

      return e(
        React.Fragment,
        null,
        settingRow("reset-resume", "Reset resume time", subHeading, actions),
        dialogOpen
          ? e(ResetDialog, { initialScope: scope, onCancel: onCancel, onReset: onReset })
          : null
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
