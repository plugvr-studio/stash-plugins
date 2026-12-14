(function () {
  "use strict";

  try {
    load();
  } catch (error) {
    console.error("Delete from Player failed to load.", error);
  }

  function load() {
    const PluginApi = window.PluginApi;
    if (
      !PluginApi?.React?.createElement ||
      typeof PluginApi.patch?.after !== "function" ||
      typeof PluginApi.GQL?.useConfigurationQuery !== "function"
    ) {
      return;
    }

    const React = PluginApi.React;
    const e = React.createElement;
    const useConfigurationQuery = PluginApi.GQL.useConfigurationQuery;
    const PLUGIN_ID = "delete-from-player";
    const LABEL = "Delete scene";
    const BUTTON_CLASS = "plugvr-delete-from-player";
    const SIZE_ID = "plugvr-delete-from-player-size";
    const FILE_SIZE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];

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

    function formatFileSize(bytes) {
      if (!Number.isSafeInteger(bytes) || bytes < 0) {
        return "";
      }

      let value = bytes;
      let unit = 0;
      while (value >= 1024 && unit < FILE_SIZE_UNITS.length - 1) {
        value /= 1024;
        unit += 1;
      }
      const number = value.toLocaleString(undefined, { maximumFractionDigits: unit >= 3 ? 1 : 0 });
      return number + " " + FILE_SIZE_UNITS[unit];
    }

    // ScenePage renders this keyed action inside its operations menu even when
    // the menu is closed. Its callback opens Stash's own DeleteScenesDialog.
    function findDeleteAction(node) {
      for (const child of Array.isArray(node) ? node : [node]) {
        if (!React.isValidElement(child)) {
          continue;
        }
        if (child.key === "delete-scene" && typeof child.props.onClick === "function") {
          return child.props.onClick;
        }
        const action = findDeleteAction(child.props.children);
        if (action) {
          return action;
        }
      }
      return null;
    }

    async function leaveFullscreen(button) {
      const fullscreen = document.fullscreenElement || document.webkitFullscreenElement;
      if (fullscreen?.contains(button)) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        await exit.call(document);
        return;
      }

      // Video.js can use a full-window layout when the browser has no native
      // fullscreen API. It exposes the player on its root element.
      const player = button.closest("#VideoJsPlayer.vjs-fullscreen")?.player;
      await player?.exitFullscreen();
    }

    function PlayerDeleteControl({ action, sceneId, fileSize: playbackFileSize }) {
      const { data } = useConfigurationQuery();
      const configuration = data?.configuration;
      const settings = configuration?.plugins?.[PLUGIN_ID];
      const showButton = Boolean(configuration) && settings?.hideDeleteButton !== true;
      const fileSize = settings?.hideFileSize === true ? "" : playbackFileSize;
      const currentAction = React.useRef(action);
      React.useLayoutEffect(() => {
        currentAction.current = action;
      }, [action]);

      React.useLayoutEffect(() => {
        if (!showButton) {
          return;
        }
        const container = document.querySelector(".scene-player-container");
        if (!container) {
          return;
        }

        const button = document.createElement("button");
        button.type = "button";
        button.className = "vjs-control vjs-button " + BUTTON_CLASS;
        button.title = fileSize ? LABEL + " (" + fileSize + ")" : LABEL;
        button.setAttribute("aria-label", LABEL);
        button.setAttribute("aria-haspopup", "dialog");
        button.innerHTML =
          '<svg viewBox="2 2 20 20" fill="none" stroke="currentColor" ' +
          'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
          '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>';
        if (fileSize) {
          const size = document.createElement("span");
          size.id = SIZE_ID;
          size.className = SIZE_ID;
          size.textContent = fileSize;
          button.classList.add(BUTTON_CLASS + "-with-size");
          button.setAttribute("aria-describedby", SIZE_ID);
          button.append(size);
        }

        let opening = false;
        button.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.stopPropagation();
          }
        });
        button.addEventListener("click", async (event) => {
          event.stopPropagation();
          const scenePath = window.location.pathname;
          if (opening || !scenePath.replace(/\/$/, "").endsWith("/scenes/" + sceneId)) {
            return;
          }

          opening = true;
          try {
            button.closest("#VideoJsPlayer")?.querySelector("video")?.pause();
            await leaveFullscreen(button);
            if (button.isConnected && window.location.pathname === scenePath) {
              currentAction.current(scenePath);
            }
          } catch (error) {
            console.error("Delete from Player could not open the confirmation dialog.", error);
          } finally {
            opening = false;
          }
        });

        function mountButton() {
          const controls = container.querySelector("#VideoJsPlayer .vjs-control-bar");
          if (!controls) {
            return;
          }
          const compact = container.clientWidth < 720;
          button.classList.toggle(BUTTON_CLASS + "-compact", compact);
          const fullscreen = controls.querySelector(":scope > .vjs-fullscreen-control");
          // Use the time display as the insertion point when the end of the bar is clipped.
          const clipped = compact && fullscreen &&
            fullscreen.offsetLeft + fullscreen.offsetWidth > controls.clientWidth + 1;
          const time = clipped ? controls.querySelector(":scope > .vjs-current-time") : null;
          const next = time || fullscreen;
          if (button.parentElement !== controls || button.nextElementSibling !== next) {
            controls.insertBefore(button, next);
          }
        }

        mountButton();
        // Stash creates the Video.js controls after the scene commits and can
        // recreate them when playback settings change.
        const observer = new MutationObserver(mountButton);
        observer.observe(container, { childList: true, subtree: true });
        const resize = new ResizeObserver(mountButton);
        resize.observe(container);
        return () => {
          observer.disconnect();
          resize.disconnect();
          button.remove();
        };
      }, [sceneId, showButton, fileSize]);

      return null;
    }

    function SceneWithDeleteControl({ action, result, sceneId, fileSize }) {
      const target = React.useRef(null);
      let closeStaleDialog;

      // Stash reuses ScenePage when advancing its queue. Its open dialog would
      // otherwise follow the new scene and could confirm deletion of that file.
      const confirmation = target.current;
      if (confirmation) {
        const { id, path } = confirmation;
        const children = result.props.children.slice();
        const index = children.findIndex((child) =>
          React.isValidElement(child) &&
          Array.isArray(child.props.selected) &&
          child.props.selected.length === 1 &&
          child.props.selected[0]?.id === sceneId &&
          typeof child.props.onClose === "function"
        );
        if (index !== -1) {
          const dialog = children[index];
          const close = (deleted) => {
            if (target.current === confirmation) {
              target.current = null;
              dialog.props.onClose(deleted && path === window.location.pathname);
              if (!deleted && path === window.location.pathname) {
                window.requestAnimationFrame(() => {
                  if (path === window.location.pathname && document.activeElement === document.body) {
                    // Closing can recreate the player, so focus its live control.
                    document.querySelector("#VideoJsPlayer ." + BUTTON_CLASS)
                      ?.focus({ preventScroll: true });
                  }
                });
              }
            }
          };
          if (id === sceneId && path === window.location.pathname) {
            children[index] = React.cloneElement(dialog, { onClose: close });
          } else {
            children[index] = null;
            closeStaleDialog = close;
          }
          result = React.cloneElement(result, null, ...children);
        }
      }

      React.useLayoutEffect(() => {
        closeStaleDialog?.(false);
      }, [closeStaleDialog]);

      function open(path) {
        target.current = { id: sceneId, path };
        action();
      }

      return e(
        React.Fragment,
        null,
        result,
        e(
          PluginBoundary,
          { label: "Delete from Player" },
          e(PlayerDeleteControl, { action: open, sceneId, fileSize })
        )
      );
    }

    PluginApi.patch.after("ScenePage", (props, ...args) => {
      const result = args[args.length - 1];
      const action = findDeleteAction(result);
      if (!action || !props.scene?.id || !Array.isArray(result.props.children)) {
        return result;
      }
      return e(SceneWithDeleteControl, {
        action,
        result,
        sceneId: props.scene.id,
        // Stash puts the primary file first and uses it for scene playback.
        fileSize: formatFileSize(props.scene.files?.[0]?.size),
      });
    });
  }
})();
