(function () {
  "use strict";

  try {
    load();
  } catch (err) {
    console.error("Reset resume time and play count failed to load.", err);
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

    const PLUGIN_LABEL = "Reset resume time and play count";
    const CONFIRM_WARNING = "This cannot be undone.";
    const MUTED = "var(--bs-secondary-color, #bfccd6)";
    const PRIMARY = "var(--bs-primary, #137cbd)";

    // What the plugin can reset. For each: the scenes that have something to
    // reset, the mutation that resets one scene ($id is its ID), what that
    // mutation returns when it worked, and the scene fields it changes.
    const KINDS = {
      resume: {
        label: "Resume Time",
        description: "Where playback continues",
        filter: { resume_time: { value: 0, modifier: "GREATER_THAN" } },
        // Play Duration is left as it is.
        mutation: "sceneResetActivity(id: $id, reset_resume: true, reset_duration: false)",
        succeeded: function (value) {
          return value === true;
        },
        fields: ["resume_time"],
      },
      plays: {
        label: "Play Count",
        description: "Plays, play history and Last Played",
        filter: { play_count: { value: 0, modifier: "GREATER_THAN" } },
        // Deletes every recorded play, so play history and Last Played go too.
        mutation: "sceneResetPlayCount(id: $id)",
        succeeded: function (value) {
          return value === 0;
        },
        fields: ["play_count", "play_history", "last_played_at"],
      },
    };
    const KIND_ORDER = ["resume", "plays"];

    // What a reset covers. what says which KINDS to reset; mode is "all" or
    // "tags"; tags are the tags Stash's TagSelect returned ({ id, name, ... }).
    const DEFAULT_SCOPE = {
      what: { resume: true, plays: false },
      mode: "all",
      tags: [],
      matchAll: false,
      subTags: true,
    };

    function chosenKinds(scope) {
      return KIND_ORDER.filter(function (kind) {
        return Boolean(scope.what && scope.what[kind]);
      });
    }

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
            color: MUTED,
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
      function field(name) {
        return (Array.isArray(fields) ? fields : []).filter(function (item) {
          return item && item.name === name;
        })[0];
      }
      const activity = field("sceneResetActivity");
      const args = (activity && Array.isArray(activity.args) ? activity.args : []).map(
        function (arg) {
          return arg && arg.name;
        }
      );
      if (
        args.indexOf("reset_resume") < 0 ||
        args.indexOf("reset_duration") < 0 ||
        !field("sceneResetPlayCount")
      ) {
        throw new Error(
          "Stash does not provide sceneResetActivity and sceneResetPlayCount, which came in v0.27.0."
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

    // The scenes in scope that have kind to reset, as a SceneFilterType. Stash
    // ignores a tag criterion with no tags and returns every scene, so a tag
    // scope without tags is an error here, never a reset of every scene.
    function sceneFilter(scope, kind) {
      const filter = Object.assign({}, KINDS[kind].filter);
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

    async function sceneIds(stash, scope, kind) {
      const data = await query(stash, SCENE_IDS_QUERY, {
        scene_filter: sceneFilter(scope, kind),
      });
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

    // { resume: 12, plays: 4 }: the scenes each chosen kind would reset.
    async function countScenes(scope) {
      const stash = stashClient();
      const kinds = chosenKinds(scope);
      const counts = await Promise.all(
        kinds.map(function (kind) {
          return query(stash, SCENE_COUNT_QUERY, {
            scene_filter: sceneFilter(scope, kind),
          }).then(function (data) {
            const count = data && data.findScenes && data.findScenes.count;
            if (typeof count !== "number") {
              throw new Error("Stash did not return the number of scenes.");
            }
            return count;
          });
        })
      );
      const result = {};
      kinds.forEach(function (kind, i) {
        result[kind] = counts[i];
      });
      return result;
    }

    // One request that resets kind on every scene in ids: s0, s1, ... are
    // aliases of the kind's mutation.
    function resetBatchMutation(kind, count) {
      const variables = [];
      const fields = [];
      for (let i = 0; i < count; i += 1) {
        variables.push("$id" + i + ": ID!");
        fields.push("s" + i + ": " + KINDS[kind].mutation.replace("$id", "$id" + i));
      }
      return (
        "mutation ResetResumeBatch(" + variables.join(", ") + ") {\n" +
        fields.join("\n") +
        "\n}"
      );
    }

    async function resetBatch(stash, kind, ids) {
      const variables = {};
      ids.forEach(function (id, i) {
        variables["id" + i] = id;
      });
      const result = await stash.client.mutate({
        mutation: stash.gql(resetBatchMutation(kind, ids.length)),
        variables: variables,
        fetchPolicy: "no-cache",
      });
      const data = result && result.data;
      const failed = ids.filter(function (id, i) {
        return !data || !KINDS[kind].succeeded(data["s" + i]);
      });
      if (failed.length) {
        throw new Error(
          "Stash did not confirm the reset of " + sceneCountLabel(failed.length) + "."
        );
      }
    }

    // The changed fields as the rest of the UI has them cached, and the cached
    // scene lists, which may filter or sort by them: dropped, so they are read
    // again from Stash when next shown.
    function refreshCache(stash, ids, fields) {
      try {
        const cache = stash.client.cache;
        if (!cache || typeof cache.evict !== "function") {
          return;
        }
        ids.forEach(function (id) {
          const cacheId = cache.identify({ __typename: "Scene", id: id });
          fields.forEach(function (fieldName) {
            cache.evict({ id: cacheId, fieldName: fieldName });
          });
        });
        cache.evict({ id: "ROOT_QUERY", fieldName: "findScenes" });
        if (fields.indexOf("play_count") >= 0) {
          // Settings → Stats shows the total play count and scenes played.
          cache.evict({ id: "ROOT_QUERY", fieldName: "stats" });
        }
        cache.gc();
      } catch (err) {
        console.error(PLUGIN_LABEL + " could not refresh Stash's cache.", err);
      }
    }

    // Resets each chosen kind on the scenes in scope that have it, one kind
    // after the other, BATCH_SIZE scenes at a time. Reports progress as
    // (kind, done, total) and returns [{ kind, count }]. When a batch fails it
    // throws an Error with kind, done, total, finished (the kinds already
    // reset) and remaining (the kinds not started) set; resetting is
    // idempotent, so running it again finishes the rest.
    async function resetScenes(scope, onProgress) {
      const stash = stashClient();
      const kinds = chosenKinds(scope);
      const finished = [];
      for (let k = 0; k < kinds.length; k += 1) {
        const kind = kinds[k];
        let ids = [];
        let done = 0;
        let attempted = [];
        try {
          ids = await sceneIds(stash, scope, kind);
          onProgress(kind, 0, ids.length);
          for (let start = 0; start < ids.length; start += BATCH_SIZE) {
            const batch = ids.slice(start, start + BATCH_SIZE);
            attempted = attempted.concat(batch);
            await resetBatch(stash, kind, batch);
            done += batch.length;
            onProgress(kind, done, ids.length);
          }
        } catch (err) {
          const stopped = new Error(errorText(err, "Stash returned an error."));
          stopped.kind = kind;
          stopped.done = done;
          stopped.total = ids.length;
          stopped.finished = finished.slice();
          stopped.remaining = kinds.slice(k + 1);
          throw stopped;
        } finally {
          refreshCache(stash, attempted, KINDS[kind].fields);
        }
        finished.push({ kind: kind, count: ids.length });
      }
      return finished;
    }

    function sceneCountLabel(count) {
      return count === 1 ? "1 scene" : count + " scenes";
    }

    function sentence(text) {
      return /[.!?…]$/.test(text) ? text : text + ".";
    }

    function capitalised(text) {
      return text.charAt(0).toUpperCase() + text.slice(1);
    }

    // "A", "A or B", "A, B and C": the last joined with word.
    function list(items, word) {
      if (items.length < 2) {
        return items.join("");
      }
      return items.slice(0, -1).join(", ") + " " + word + " " + items[items.length - 1];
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
      return "tagged " + list(names, scope.matchAll ? "and" : "or");
    }

    // "Resume Time", "Play Count", "Resume Time and Play Count".
    function kindsLabel(kinds) {
      return list(
        kinds.map(function (kind) {
          return KINDS[kind].label;
        }),
        "and"
      );
    }

    // "Resume Time reset on 12 scenes and Play Count reset on 4 scenes.", led
    // by "Scenes tagged VR: " for a tag scope. A kind that found no scene is
    // said separately, never as "reset on 0 scenes".
    function doneText(scope, results) {
      const changed = results
        .filter(function (result) {
          return result.count > 0;
        })
        .map(function (result) {
          return KINDS[result.kind].label + " reset on " + sceneCountLabel(result.count);
        });
      const untouched = results
        .filter(function (result) {
          return result.count === 0;
        })
        .map(function (result) {
          return result.kind;
        });
      let text = changed.length ? list(changed, "and") + "." : "nothing to reset.";
      if (changed.length && untouched.length) {
        text += " " + kindsLabel(untouched) + " had nothing to reset.";
      }
      return isTagScope(scope)
        ? "Scenes " + tagsPhrase(scope) + ": " + text
        : capitalised(text);
    }

    // What the row says when resetScenes fails. Scenes reset before a failed
    // batch stay reset, so the text says how far it got.
    function failureText(err) {
      const text = errorText(err, "Stash returned an error.");
      const cause = sentence(capitalised(text));
      const label = err && KINDS[err.kind] ? KINDS[err.kind].label : "";
      const before = (err && Array.isArray(err.finished) ? err.finished : [])
        .map(function (result) {
          return KINDS[result.kind].label + " was reset on " + sceneCountLabel(result.count) + ". ";
        })
        .join("");
      const remaining = err && Array.isArray(err.remaining) ? err.remaining : [];
      const notStarted = remaining.length
        ? " " + kindsLabel(remaining) + " was not reset."
        : "";
      const again = " Run the reset again with the same choice to reset the rest.";
      if (err && typeof err.done === "number" && err.done > 0) {
        return (
          before + label + " reset stopped after " + err.done + " of " +
          sceneCountLabel(err.total) + ". " + cause + notStarted + again
        );
      }
      if (before) {
        return before + label + " reset failed. " + cause + again;
      }
      return (label ? label + " reset failed. " : "Reset failed. ") + cause + notStarted;
    }

    function button(className, label, onClick, disabled, extra) {
      return e(
        "button",
        Object.assign(
          {
            type: "button",
            className: "btn " + className,
            onClick: onClick || undefined,
            disabled: disabled,
          },
          extra
        ),
        label
      );
    }

    // A Bootstrap switch. label may be text or elements.
    function switchControl(id, label, checked, onChange) {
      return e(
        "div",
        { className: "custom-control custom-switch" },
        e("input", {
          type: "checkbox",
          className: "custom-control-input",
          id: id,
          checked: checked,
          onChange: function (event) {
            onChange(event.target.checked);
          },
        }),
        e("label", { className: "custom-control-label", htmlFor: id }, label)
      );
    }

    // Buttons side by side, one of them chosen: [{ value, label, id }].
    function segmented(label, options, value, onChange, small) {
      return e(
        "div",
        { className: "btn-group" + (small ? " btn-group-sm" : ""), role: "group", "aria-label": label },
        options.map(function (option) {
          const active = option.value === value;
          return button(
            active ? "btn-primary" : "btn-secondary",
            option.label,
            function () {
              onChange(option.value);
            },
            false,
            { key: option.value, id: option.id, "aria-pressed": active }
          );
        })
      );
    }

    function sectionLabel(text) {
      return e(
        "div",
        {
          style: {
            margin: "0 0 0.5rem",
            fontSize: "0.75rem",
            fontWeight: 600,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: MUTED,
          },
        },
        text
      );
    }

    // Small line icons in the text colour.
    function icon(kind) {
      let shapes;
      if (kind === "tick") {
        shapes = [e("polyline", { key: "t", points: "3,8.5 6.5,12 13,4.5" })];
      } else if (kind === "history") {
        shapes = [
          e("path", { key: "c", d: "M2.5 8 A5.5 5.5 0 1 0 4.1 4.1" }),
          e("polyline", { key: "a", points: "1.9,1.9 4.1,4.1 6.6,3.5" }),
          e("polyline", { key: "h", points: "8,5 8,8 10.25,9.5" }),
        ];
      } else {
        shapes = [
          e("path", { key: "t", d: "M8 1.75 L14.75 13.75 H1.25 Z" }),
          e("line", { key: "l", x1: 8, y1: 6.25, x2: 8, y2: 9.25 }),
          e("line", { key: "d", x1: 8, y1: 11.5, x2: 8, y2: 11.6 }),
        ];
      }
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

    // The scenes each chosen kind would reset, counted again a moment after
    // each change. { state: "none" | "counting" | "ready" | "failed" }; ready
    // has value: { resume: 12, plays: 4 }. A count is kept with the choice it
    // was made for, so a changed choice shows "counting" at once, never the
    // previous choice's numbers.
    function useSceneCount(scope) {
      const kinds = chosenKinds(scope);
      const tagKey = tagIds(scope).join(",");
      const ready = kinds.length > 0 && !(isTagScope(scope) && !tagKey);
      const key = [kinds.join("+"), scope.mode, tagKey, scope.matchAll, scope.subTags].join("|");
      const [count, setCount] = React.useState({ key: "" });
      React.useEffect(
        function () {
          if (!ready) {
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
      if (!ready) {
        return { state: "none" };
      }
      return count.key === key ? count : { state: "counting" };
    }

    function totalCount(count) {
      if (count.state !== "ready") {
        return null;
      }
      return Object.keys(count.value).reduce(function (sum, kind) {
        return sum + count.value[kind];
      }, 0);
    }

    // The panel above the notes: for each chosen kind, the number of scenes it
    // will reset, large, and under them which scenes the reset covers. The
    // panel keeps its height while the numbers are counted again.
    function summaryPanel(scope, count) {
      const kinds = chosenKinds(scope);
      const panelStyle = {
        margin: "1.25rem 0 0.85rem",
        border: "1px solid var(--bs-border-color, #394b59)",
        borderRadius: "0.375rem",
        background: "rgba(0, 0, 0, 0.18)",
      };
      const numberStyle = {
        minWidth: "2.25rem",
        fontSize: "1.9rem",
        fontWeight: 600,
        lineHeight: 1,
        fontVariantNumeric: "tabular-nums",
      };

      if (count.state === "none" || count.state === "failed") {
        const failed = count.state === "failed";
        let title = "Choose at least one tag";
        let detail = "The scenes are counted when a tag is chosen.";
        if (failed) {
          title = "Could not count the scenes";
          detail = sentence(count.message || "Stash returned an error.");
        } else if (!kinds.length) {
          title = "Choose what to reset";
          detail = "Turn on Resume Time, Play Count or both.";
        }
        return e(
          "div",
          {
            className: "reset-resume-summary",
            role: "status",
            style: Object.assign({}, panelStyle, {
              display: "flex",
              alignItems: "center",
              gap: "1rem",
              padding: "0.85rem 1rem",
            }),
          },
          e("div", { style: Object.assign({ color: MUTED, textAlign: "center" }, numberStyle) },
            failed ? "?" : "–"),
          e(
            "div",
            null,
            e("div", { className: failed ? "text-danger" : undefined, style: { fontWeight: 500 } }, title),
            e("div", { style: { marginTop: "0.15rem", fontSize: "0.8125rem", color: MUTED } }, detail)
          )
        );
      }

      const tiles = kinds.map(function (kind) {
        const value = count.state === "ready" ? count.value[kind] : null;
        const settled = typeof value === "number" && value > 0;
        let detail = "Counting scenes…";
        if (typeof value === "number") {
          detail = value === 0
            ? "Nothing to reset"
            : (value === 1 ? "scene" : "scenes") + " will be reset to 0";
        }
        return e(
          "div",
          {
            key: kind,
            style: { display: "flex", alignItems: "center", gap: "0.75rem", flex: "1 1 0", minWidth: "11rem" },
          },
          e(
            "div",
            { style: Object.assign({ color: settled ? "inherit" : MUTED }, numberStyle) },
            typeof value === "number" ? value.toLocaleString() : "…"
          ),
          e(
            "div",
            { style: { minWidth: 0 } },
            e("div", { style: { fontWeight: 500 } }, KINDS[kind].label),
            e("div", { style: { fontSize: "0.8125rem", color: MUTED } }, detail)
          )
        );
      });

      return e(
        "div",
        { className: "reset-resume-summary", role: "status", style: panelStyle },
        e(
          "div",
          {
            style: {
              display: "flex",
              flexWrap: "wrap",
              gap: "0.75rem 1.5rem",
              padding: "0.85rem 1rem",
            },
          },
          tiles
        ),
        e(
          "div",
          {
            style: {
              padding: "0.45rem 1rem",
              borderTop: "1px solid var(--bs-border-color, #394b59)",
              fontSize: "0.8125rem",
              color: MUTED,
            },
          },
          isTagScope(scope) ? "Scenes " + tagsPhrase(scope) : "Every scene in the library"
        )
      );
    }

    // What stays, what else goes, and the warning.
    function notes(scope) {
      const what = scope.what || {};
      const kept = [];
      if (!what.resume) {
        kept.push("Resume Time");
      }
      if (!what.plays) {
        kept.push("Play Count");
      }
      kept.push("Play Duration");
      const line = { display: "flex", alignItems: "center", gap: "0.5rem" };
      return e(
        "div",
        { style: { fontSize: "0.875rem" } },
        e(
          "div",
          { style: Object.assign({ color: MUTED }, line) },
          icon("tick"),
          sentence(list(kept, "and") + (kept.length === 1 ? " is" : " are") + " kept")
        ),
        what.plays
          ? e(
              "div",
              { style: Object.assign({ color: MUTED, marginTop: "0.3rem" }, line) },
              icon("history"),
              "Resetting Play Count also clears the play history and Last Played."
            )
          : null,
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

    // A card that turns one kind on or off.
    function kindCard(scope, kind, onChange) {
      const on = Boolean(scope.what && scope.what[kind]);
      return e(
        "div",
        {
          key: kind,
          style: {
            flex: "1 1 12rem",
            padding: "0.6rem 0.75rem",
            border: "1px solid " + (on ? PRIMARY : "var(--bs-border-color, #394b59)"),
            borderRadius: "0.375rem",
            background: on ? "rgba(19, 124, 189, 0.16)" : "rgba(0, 0, 0, 0.12)",
            transition: "border-color 0.15s, background-color 0.15s",
          },
        },
        switchControl(
          "reset-resume-what-" + kind,
          e(
            React.Fragment,
            null,
            e("span", { style: { display: "block", fontWeight: 500 } }, KINDS[kind].label),
            e(
              "span",
              { style: { display: "block", fontSize: "0.8125rem", color: MUTED } },
              KINDS[kind].description
            )
          ),
          on,
          onChange
        )
      );
    }

    // The dialog that opens from the settings row: what to reset, on which
    // scenes, how many that is, and the Reset button. initialScope is the last
    // choice; onCancel and onReset are given the choice the dialog ends with.
    function ResetDialog(props) {
      const [scope, setScope] = React.useState(props.initialScope);
      const count = useSceneCount(scope);
      const TagSelect = pluginComponent(PluginApi.components, "TagSelect");
      const kinds = chosenKinds(scope);

      function update(changes) {
        setScope(function (current) {
          return Object.assign({}, current, changes);
        });
      }

      function setKind(kind, on) {
        setScope(function (current) {
          const what = Object.assign({}, current.what);
          what[kind] = on;
          return Object.assign({}, current, { what: what });
        });
      }

      const tagOptions = isTagScope(scope) && TagSelect
        ? e(
            "div",
            { style: { marginTop: "0.65rem" } },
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
            e(
              "div",
              {
                style: {
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.5rem 1rem",
                  marginTop: "0.6rem",
                },
              },
              scope.tags.length > 1
                ? segmented(
                    "Which tags a scene needs",
                    [
                      { value: false, label: "Any of these tags", id: "reset-resume-match-any" },
                      { value: true, label: "All of these tags", id: "reset-resume-match-all" },
                    ],
                    Boolean(scope.matchAll),
                    function (value) { update({ matchAll: value }); },
                    true
                  )
                : e("span", null),
              switchControl("reset-resume-sub-tags", "Include sub-tags", scope.subTags,
                function (checked) { update({ subTags: checked }); })
            )
          )
        : null;

      const body = e(
        React.Fragment,
        null,
        sectionLabel("What to reset"),
        e(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "0.5rem" } },
          KIND_ORDER.map(function (kind) {
            return kindCard(scope, kind, function (on) { setKind(kind, on); });
          })
        ),
        e("div", { style: { height: "1.25rem" } }),
        sectionLabel("Which scenes"),
        segmented(
          "Which scenes",
          [
            { value: "all", label: "All scenes", id: "reset-resume-scope-all" },
            { value: "tags", label: "Scenes with tags", id: "reset-resume-scope-tags" },
          ].filter(function (option) {
            return option.value === "all" || TagSelect;
          }),
          isTagScope(scope) && TagSelect ? "tags" : "all",
          function (value) { update({ mode: value }); }
        ),
        tagOptions,
        summaryPanel(scope, count),
        notes(scope)
      );

      const total = totalCount(count);
      const canReset =
        kinds.length > 0 &&
        !(isTagScope(scope) && !tagIds(scope).length) &&
        total !== 0;
      function cancel() {
        props.onCancel(scope);
      }

      const title = kinds.length ? "Reset " + kindsLabel(kinds) : "Reset";
      const cancelButton = button("btn-secondary", "Cancel", cancel);
      const resetButton = button(
        "btn-danger",
        kinds.length === 1 ? "Reset " + KINDS[kinds[0]].label : kinds.length ? "Reset both" : "Reset",
        function () {
          props.onReset(scope);
        },
        !canReset,
        { id: "reset-resume-confirm" }
      );

      const Modal = bootstrap("Modal");
      const Header = Modal && pluginComponent(Modal, "Header");
      const Title = Modal && pluginComponent(Modal, "Title");
      const Body = Modal && pluginComponent(Modal, "Body");
      const Footer = Modal && pluginComponent(Modal, "Footer");
      if (!Modal || !Header || !Title || !Body || !Footer) {
        return e(
          "div",
          { role: "dialog", "aria-label": title },
          e("p", { style: { margin: "0 0 0.75rem", fontWeight: 600 } }, title),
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
        e(Header, { closeButton: true }, e(Title, null, title)),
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
          const results = await resetScenes(chosen, function (kind, done, total) {
            show(
              "working",
              "Resetting " + KINDS[kind].label + ": " + done + " of " +
                sceneCountLabel(total) + "…"
            );
          });
          show("done", doneText(chosen, results));
        } catch (err) {
          show("failed", failureText(err));
        }
      }

      const label = "Options…";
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
          subHeading =
            "Set Resume Time or Play Count to 0 for every scene, or for scenes with chosen tags.";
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
        settingRow("reset-resume", "Reset resume time and play count", subHeading, actions),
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
          e(PluginBoundary, { label: PLUGIN_LABEL }, e(ResetResumeRow))
        );
        args[0] = Object.assign({}, props, { children: children });
        return args;
      } catch (err) {
        console.error(PLUGIN_LABEL + " left Settings tools unchanged.", err);
        return args;
      }
    });
  }
})();
