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
        description: "Scene views, play history and Last Played",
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

    function responseError(result) {
      return result && (result.error || (result.errors && result.errors[0]));
    }

    async function query(stash, text, variables) {
      const result = await stash.client.query({
        query: stash.gql(text),
        variables: variables,
        fetchPolicy: "no-cache",
        errorPolicy: "none",
        context: { queryDeduplication: false },
      });
      const error = responseError(result);
      if (error) {
        throw error;
      }
      if (result && (result.loading || result.partial)) {
        throw new Error("Stash returned an incomplete response.");
      }
      return result && result.data;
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
          return (typeof id === "string" && id.trim() !== "") || Number.isSafeInteger(id);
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
        if (!ids.length || ids.length !== scope.tags.length) {
          throw new Error("Choose valid tags.");
        }
        filter.tags = {
          value: ids,
          modifier: scope.matchAll && ids.length > 1 ? "INCLUDES_ALL" : "INCLUDES",
          depth: scope.subTags ? -1 : 0,
        };
      }
      return filter;
    }

    async function sceneValues(stash, scope, kind, remaining) {
      const field = kind === "resume" ? "resume_time" : "play_count";
      const data = await query(stash, `
        query ResetResumeScenes($scene_filter: SceneFilterType) {
          findScenes(scene_filter: $scene_filter, filter: { per_page: -1 }) {
            scenes { id ${field} }
          }
        }
      `, {
        scene_filter: sceneFilter(scope, kind),
      });
      const scenes = data && data.findScenes && data.findScenes.scenes;
      if (!Array.isArray(scenes)) {
        throw new Error("Stash did not return the list of scenes.");
      }
      const values = new Map();
      for (const scene of scenes) {
        if (!scene || typeof scene.id !== "string" || !scene.id.trim()) {
          throw new Error("Stash returned an invalid scene ID.");
        }
        const value = scene[field];
        if (!Number.isFinite(value) || value <= 0 ||
            (values.has(scene.id) && values.get(scene.id) !== value)) {
          throw new Error("Stash returned an invalid " + KINDS[kind].label + " value.");
        }
        if (!remaining || remaining[kind].has(scene.id)) values.set(scene.id, value);
      }
      return values;
    }

    // Both the preview and the final check use the same eligibility rules.
    // A retry can only narrow the original selection, independently per kind.
    async function snapshot(stash, scope, remaining) {
      const values = {};
      await Promise.all(chosenKinds(scope).map(async function (kind) {
        values[kind] = await sceneValues(stash, scope, kind, remaining);
      }));
      return values;
    }

    function selectionChanges(kinds, reviewed, fresh) {
      const changes = [];
      for (const kind of kinds) {
        let added = 0;
        let updated = 0;
        for (const [id, value] of fresh[kind]) {
          if (!reviewed[kind].has(id)) added += 1;
          else if (reviewed[kind].get(id) !== value) updated += 1;
        }
        const removed = reviewed[kind].size - fresh[kind].size + added;
        if (added || removed || updated) {
          changes.push(KINDS[kind].label + " changed. " + added + " added, " +
            removed + " removed, " + updated + " updated.");
        }
      }
      return changes.join(" ");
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

    async function resetBatch(stash, kind, ids, outcome) {
      const variables = {};
      ids.forEach(function (id, i) {
        variables["id" + i] = id;
      });
      let result;
      try {
        result = await stash.client.mutate({
          mutation: stash.gql(resetBatchMutation(kind, ids.length)),
          variables: variables,
          fetchPolicy: "no-cache",
          // Apollo 3 otherwise rejects partial results and drops successful aliases.
          errorPolicy: "all",
        });
      } catch (err) {
        outcome.unknown.push(...ids);
        return errorText(err, "No response from Stash.");
      }
      const data = result && result.data;
      ids.forEach(function (id, i) {
        const value = data ? data["s" + i] : undefined;
        if (value == null) {
          outcome.unknown.push(id);
        } else if (KINDS[kind].succeeded(value)) {
          outcome.confirmed.push(id);
        } else {
          outcome.failed.push(id);
        }
      });
      const error = responseError(result);
      if (error || outcome.failed.length || outcome.unknown.length) {
        return errorText(error, "Stash did not confirm every reset.");
      }
      return null;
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

    // Validate every selected set, even an empty one, before the first write.
    // Later operations always use the reviewed IDs, never a new library query.
    async function resetScenes(job, onProgress) {
      const { scope, reviewed, remaining } = job;
      const stash = stashClient();
      const kinds = chosenKinds(scope);
      const fresh = await snapshot(stash, scope, remaining);
      const changes = selectionChanges(kinds, reviewed, fresh);
      if (changes) {
        return { revised: { changes, values: fresh } };
      }

      const outcomes = [];
      let problem = null;
      for (const kind of kinds) {
        const ids = Array.from(reviewed[kind].keys());
        const outcome = { kind, confirmed: [], failed: [], unknown: [], unattempted: [] };
        outcomes.push(outcome);
        let attempted = 0;
        if (!problem && ids.length) {
          onProgress(kind, 0, ids.length);
          while (!problem && attempted < ids.length) {
            const batch = ids.slice(attempted, attempted + BATCH_SIZE);
            problem = await resetBatch(stash, kind, batch, outcome);
            attempted += batch.length;
            onProgress(kind, outcome.confirmed.length, ids.length);
          }
          refreshCache(stash, ids.slice(0, attempted), KINDS[kind].fields);
        }
        outcome.unattempted = ids.slice(attempted);
      }
      return { problem, outcomes };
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

    function retryScope(scope) {
      if (!isTagScope(scope)) return "All scenes in the library.";
      const tags = scope.tags.map(tag => tag.name || "Tag #" + tag.id);
      const match = tags.length === 1 ? "Tag" : scope.matchAll ? "All of these tags" : "Any of these tags";
      return match + ": " + tags.join(", ") + ". " +
        (scope.subTags ? "Sub-tags included." : "Sub-tags excluded.");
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
          return result.confirmed.length > 0;
        })
        .map(function (result) {
          return KINDS[result.kind].label + " reset on " + sceneCountLabel(result.confirmed.length);
        });
      const untouched = results
        .filter(function (result) {
          return result.confirmed.length === 0;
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

    function retryIds(outcomes) {
      const remaining = {};
      let any = false;
      for (const result of outcomes) {
        const ids = new Set(result.failed.concat(result.unknown, result.unattempted));
        remaining[result.kind] = ids;
        if (ids.size) any = true;
      }
      return any ? remaining : null;
    }

    function failureText(run, remaining) {
      let text = "Reset stopped. " + sentence(run.problem);
      for (const result of run.outcomes) {
        text += " " + KINDS[result.kind].label + ": " +
          result.confirmed.length + " confirmed, " + result.failed.length + " failed, " +
          result.unknown.length + " unknown, " + result.unattempted.length + " unattempted.";
      }
      if (run.outcomes.some(function (r) { return r.unknown.length; })) {
        text += " Writes with unknown outcomes may have taken effect.";
      }
      return remaining ? text + " Review the remaining scenes before retrying." : text;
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

    // Each edit produces a new scope object, including a return to a previous
    // choice. Only a snapshot for that exact choice can enable confirmation.
    function useSceneCount(scope, remaining, revised) {
      const ready = chosenKinds(scope).length > 0 && !(isTagScope(scope) && !scope.tags.length);
      const [count, setCount] = React.useState({});
      React.useEffect(
        function () {
          if (!ready || revised) {
            return undefined;
          }
          let cancelled = false;
          const timer = setTimeout(async function () {
            try {
              const value = await snapshot(stashClient(), scope, remaining);
              if (!cancelled) setCount({ scope, state: "ready", value });
            } catch (err) {
              if (!cancelled) setCount({ scope, state: "failed", message: errorText(err, "") });
            }
          }, COUNT_DELAY_MS);
          return function () {
            cancelled = true;
            clearTimeout(timer);
          };
        },
        [scope, remaining, revised]
      );
      if (!ready) {
        return { state: "none" };
      }
      if (revised) {
        return { state: "ready", value: revised.values };
      }
      return count.scope === scope ? count : { state: "counting" };
    }

    // The panel above the notes: for each chosen kind, the number of scenes it
    // will reset, large, and under them which scenes the reset covers. The
    // panel keeps its height while the numbers are counted again.
    function summaryPanel(scope, count, retry) {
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
        const value = count.state === "ready" ? count.value[kind].size : null;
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
          retry ? "Remaining scenes from the previous reset" :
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
          "p",
          { style: { margin: "0.65rem 0 0" } },
          "Pause playback until the reset finishes. New activity after the final check can be cleared. " +
          "The reset continues if you switch tabs. Return to Tools to check progress."
        ),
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
      const revised = scope === props.initialScope && props.revised;
      const count = useSceneCount(scope, props.remaining, revised);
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
                update({ tags: Array.isArray(items) ? items.map(tag => ({ ...tag })) : [] });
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

      const choices = e(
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
        tagOptions
      );
      const body = e(
        React.Fragment,
        null,
        props.remaining
          ? e(React.Fragment, null,
              e("p", { style: { overflowWrap: "anywhere" } }, retryScope(scope)),
              e("p", null, "Only still eligible scenes from the previous reset are included. " +
                "Confirmed resets are excluded. Check for new activity before retrying."))
          : choices,
        revised ? e("p", { className: "alert alert-warning", role: "alert" },
          revised.changes + " Nothing was written. Review the updated selection and confirm again.") : null,
        summaryPanel(scope, count, props.remaining),
        notes(scope)
      );

      const canReset = count.state === "ready" && kinds.some(function (kind) {
        return count.value[kind].size > 0;
      });
      function cancel() {
        props.onCancel(scope);
      }

      const title = kinds.length ? "Reset " + kindsLabel(kinds) : "Reset";
      const cancelButton = button("btn-secondary", "Cancel", cancel);
      const resetButton = button(
        "btn-danger",
        kinds.length === 1 ? "Reset " + KINDS[kinds[0]].label : kinds.length ? "Reset both" : "Reset",
        function () {
          if (canReset) props.onReset(scope, count.value);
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

    // Tools can unmount while Stash is processing a batch. Own the job here,
    // once per loaded page, and let each settings row observe the latest view.
    const listeners = new Set();
    let nextJobId = 1;
    let current = { state: "checking", scope: DEFAULT_SCOPE, dialog: null, job: null };

    function publish(changes) {
      current = Object.assign({}, current, changes);
      listeners.forEach(listener => listener(current));
    }

    function subscribe(listener) {
      listeners.add(listener);
      listener(current);
      if (current.state === "checking" || current.state === "incompatible") {
        const checking = current;
        checkCompatibility().then(
          function () {
            if (current === checking) publish({ state: "ready" });
          },
          function (err) {
            if (current === checking) publish({ state: "incompatible", message: errorText(err, "") });
          }
        );
      }
      return function () { listeners.delete(listener); };
    }

    async function confirm(dialog, chosen, reviewed) {
      // Consume this exact dialog and take the lock before the first await.
      // A new confirmation replaces the old job even if verification fails.
      if (!dialog || current.dialog !== dialog || current.state === "working") return;
      // Keep the retry's tags separate from any later editable TagSelect.
      const job = dialog.jobId ? current.job : {
        id: nextJobId++,
        scope: { ...chosen, tags: chosen.tags.map(tag => ({ ...tag })) },
      };
      if (dialog.jobId && dialog.jobId !== job.id) return;
      job.reviewed = reviewed;
      publish({
        state: "working", message: "Checking the reviewed scenes…",
        dialog: null, scope: dialog.jobId ? current.scope : chosen, job,
      });
      try {
        await checkCompatibility();
        const run = await resetScenes(job, function (kind, done, total) {
          publish({ message: "Resetting " + KINDS[kind].label + ": " + done + " of " +
            sceneCountLabel(total) + "…" });
        });
        if (run.revised) {
          publish({
            state: "ready",
            dialog: { scope: chosen, jobId: dialog.jobId, remaining: job.remaining, revised: run.revised },
          });
        } else {
          job.outcomes = run.outcomes;
          job.remaining = retryIds(run.outcomes);
          publish(run.problem
            ? { state: "failed", message: failureText(run, job.remaining) }
            : { state: "done", message: doneText(job.scope, run.outcomes) });
        }
      } catch (err) {
        publish({ state: "failed", message: "Could not verify the selection. " +
          errorText(err, "Stash returned an error.") });
      } finally {
        // Results and remaining IDs suffice between attempts.
        job.reviewed = null;
      }
    }

    function ResetResumeRow() {
      const [view, setView] = React.useState(current);
      React.useEffect(function () { return subscribe(setView); }, []);
      const { state, message, dialog, job } = view;
      const retry = job && job.remaining;

      function openDialog() {
        if (current === view && !disabled) publish({ dialog: { scope: view.scope } });
      }

      function reviewRemaining() {
        if (current === view && !disabled && retry) {
          publish({ dialog: { scope: job.scope, jobId: job.id, remaining: retry } });
        }
      }

      function onCancel(chosen) {
        if (current.dialog === dialog) {
          publish({ dialog: null, scope: dialog.remaining ? view.scope : chosen });
        }
      }

      const label = "Options…";
      const disabled = state === "checking" || state === "working" || Boolean(dialog);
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
        actions = retry && state !== "working" ? e(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "0.5rem" } },
          button("btn-secondary", "Review remaining…", reviewRemaining, disabled),
          button("btn-secondary", "New reset…", openDialog, disabled)
        ) : button(
          "btn-secondary",
          state === "checking" ? "Checking…" : state === "working" ? "Resetting…" : label,
          openDialog,
          disabled
        );
      }

      return e(
        React.Fragment,
        null,
        settingRow("reset-resume", "Reset resume time and play count", subHeading, actions),
        dialog
          ? e(ResetDialog, {
              initialScope: dialog.scope,
              remaining: dialog.remaining,
              revised: dialog.revised,
              onCancel,
              onReset: (chosen, reviewed) => confirm(dialog, chosen, reviewed),
            })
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
