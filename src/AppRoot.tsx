import { cleanup, computed, effect, signal } from "nsh";
import { Application, GlobalShortcut, isAvailable, Tray, Window } from "nsh/desktop";
import trayIcon from "../assets/app-icon-tray.png";
import { MainWindow } from "./windows/MainWindow";
import { FloatWindowContent } from "./windows/FloatWindow";
import { METRICS } from "./theme/tokens";
import type { ShinianStoreState } from "./state/store";

export function ShinianApp(props: {
  store: ShinianStoreState;
  enableDesktopShell?: boolean;
}) {
  const { store, enableDesktopShell = true } = props;
  const mainOpen = signal<boolean>(true);

  const desktopActive = enableDesktopShell && isAvailable;

  if (desktopActive) {
    Application.setQuitMode("explicit");

    Application.on("secondInstance", (launch) => {
      if (launch.args.includes("--float")) {
        const next = !store.floatOpen();
        store.floatOpen.set(next);
        if (next) Window.get("float")?.focus();
      } else {
        mainOpen.set(true);
        Window.get("main")?.focus();
      }
    });

    effect(() => {
      const floatShown = store.floatOpen();
      const mainShown = mainOpen();
      Tray.set({
        icon: trayIcon,
        tooltip: "拾念 — 离线写作灵感工作台",
        onClick: () => {
          mainOpen.set(true);
          Window.get("main")?.focus();
        },
        menu: [
          {
            label: mainShown ? "聚焦主窗口" : "打开拾念主窗口",
            onSelect: () => {
              mainOpen.set(true);
              Window.get("main")?.focus();
            },
          },
          {
            label: floatShown ? "隐藏悬浮速记窗" : "打开悬浮速记窗",
            onSelect: () => {
              store.floatOpen.set(!store.floatOpen());
            },
          },
          { type: "separator" },
          {
            label: "退出拾念",
            onSelect: () => Application.quit(),
          },
        ],
      });
    });

    const shortcutSignal = computed(() => store.config().globalShortcut);
    let lastRegisteredShortcut: string | null = null;
    let shortcutGen = 0;
    let nativeLoopStarted = false;
    let disposed = false;

    const startNativeLoop = () => {
      if (nativeLoopStarted) return;
      nativeLoopStarted = true;
      void (async () => {
        while (!disposed) {
          const fired = await store.waitNativeShortcutEvent();
          if (!fired || disposed) break;
          const next = !store.floatOpen();
          store.floatOpen.set(next);
          if (next) Window.get("float")?.focus();
        }
      })();
    };

    cleanup(() => {
      disposed = true;
      store.stopNativeShortcut();
    });
    Application.on("quit", () => {
      disposed = true;
      store.stopNativeShortcut();
    });

    effect(() => {
      const shortcut = shortcutSignal().trim();
      if (!shortcut || shortcut === lastRegisteredShortcut) return;
      lastRegisteredShortcut = shortcut;
      const gen = ++shortcutGen;

      // Prefer direct KDE KGlobalAccel D-Bus registration on Linux KDE Plasma
      // (avoids stalled/headless xdg-desktop-portal-kde dialogs).
      if (store.registerNativeShortcut(shortcut)) {
        store.shortcutRegistered.set(true);
        startNativeLoop();
        return;
      }

      try {
        GlobalShortcut.unregisterAll();
        void GlobalShortcut.register(shortcut.toLowerCase(), () => {
          const next = !store.floatOpen();
          store.floatOpen.set(next);
          if (next) Window.get("float")?.focus();
        })
          .then((ok) => {
            if (gen === shortcutGen) store.shortcutRegistered.set(ok);
          })
          .catch(() => {
            if (gen === shortcutGen) store.shortcutRegistered.set(false);
          });
      } catch {
        if (gen === shortcutGen) store.shortcutRegistered.set(false);
      }
    });
  }

  if (!desktopActive) {
    return <MainWindow store={store} />;
  }

  return (
    <>
      <Window
        id="main"
        title="拾念 — 写作灵感工作台"
        titleBar={{ style: "hidden", height: METRICS.topbarHeight }}
        open={mainOpen()}
        defaultSize={{ width: 1280, height: 800 }}
        minSize={{ width: 720, height: 520 }}
        restoreBounds
        closeOnPress={!store.config().closeToTray}
        onClosePress={() => {
          if (store.config().closeToTray) {
            mainOpen.set(false);
          } else {
            Application.quit();
          }
        }}
        onOpenChange={(e) => {
          mainOpen.set(e.open);
        }}
      >
        <MainWindow store={store} />
      </Window>

      <Window
        id="float"
        title="拾念速记"
        kind="panel"
        level="floating"
        frame="none"
        transparent
        open={store.floatOpen()}
        defaultSize={{ width: 420, height: 250 }}
        minSize={{ width: 340, height: 210 }}
        resizable
        closeOnEscape
        onOpenChange={(e) => {
          store.floatOpen.set(e.open);
        }}
      >
        <FloatWindowContent store={store} />
      </Window>
    </>
  );
}
