import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { T } from "gt-react";
import { createPortal } from "react-dom";

import { Button } from "../ui/button";
import { PortalContainerContext } from "../ui/portal-container";
import { OwnerWindowContext } from "../../lib/ownerWindow";
import { readAppliedThemeCss, subscribeThemeCss } from "../../themeCss";

export const TEAM_POPOUT_FRAME_NAME = "compose-team-popout";

let openedTeamPopouts = 0;

function mirrorDocumentStylesAndTitle(child: Document, title: string): () => void {
  const copies = new Map<Node, Node>();

  const syncTitle = () => {
    if (child.title !== title) {
      child.title = title;
    }
  };

  const syncHead = () => {
    syncTitle();
    const sources = document.head.querySelectorAll('style, link[rel="stylesheet"]');
    const live = new Set<Node>(sources);
    for (const [source, copy] of copies) {
      if (live.has(source)) continue;
      copy.parentNode?.removeChild(copy);
      copies.delete(source);
    }
    for (const source of sources) {
      const previous = copies.get(source);
      if (previous?.textContent === source.textContent) continue;
      const copy = child.importNode(source, true);
      if (previous) previous.parentNode?.replaceChild(copy, previous);
      else child.head.appendChild(copy);
      copies.set(source, copy);
    }
  };

  const syncRoot = () => {
    const source = document.documentElement;
    for (const name of child.documentElement.getAttributeNames()) {
      if (!source.hasAttribute(name)) child.documentElement.removeAttribute(name);
    }
    for (const name of source.getAttributeNames()) {
      child.documentElement.setAttribute(name, source.getAttribute(name) ?? "");
    }
  };

  syncHead();
  syncRoot();

  const view = child.defaultView;
  let stopThemeCss = () => {};
  if (view && typeof view.CSSStyleSheet === "function" && "adoptedStyleSheets" in child) {
    const themeCopy = new view.CSSStyleSheet();
    const syncThemeCss = () => themeCopy.replaceSync(readAppliedThemeCss());
    child.adoptedStyleSheets = [themeCopy];
    syncThemeCss();
    stopThemeCss = subscribeThemeCss(syncThemeCss);
  }

  const headObserver = new MutationObserver(syncHead);
  headObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
  const rootObserver = new MutationObserver(syncRoot);
  rootObserver.observe(document.documentElement, { attributes: true });

  return () => {
    headObserver.disconnect();
    rootObserver.disconnect();
    stopThemeCss();
  };
}

function makeNodesWithThisDocument(child: Document): void {
  Object.defineProperties(child, {
    createElement: { value: document.createElement.bind(document) },
    createElementNS: { value: document.createElementNS.bind(document) },
    createTextNode: { value: document.createTextNode.bind(document) },
    createComment: { value: document.createComment.bind(document) },
    createDocumentFragment: { value: document.createDocumentFragment.bind(document) },
  });
}

interface OfficePopoutHandle {
  readonly window: Window;
  readonly container: HTMLElement;
  readonly popups: HTMLElement;
  readonly cleanup: () => void;
}

function openOfficePopoutWindow(
  frameName: string,
  title: string,
  onUserClose: () => void,
  onVisibilityChange: (hidden: boolean) => void,
): OfficePopoutHandle | null {
  const child = window.open("about:blank", frameName, "popup,width=960,height=720");
  if (child === null || child.closed) {
    return null;
  }

  const childDoc = child.document;
  makeNodesWithThisDocument(childDoc);
  const stopMirroring = mirrorDocumentStylesAndTitle(childDoc, title);

  const container = document.createElement("div");
  container.className = "flex h-dvh min-h-0 flex-col bg-background text-foreground";
  childDoc.body.appendChild(container);

  const popups = document.createElement("div");
  childDoc.body.appendChild(popups);

  let disposed = false;

  const handleVisibilityChange = () => {
    if (disposed) return;
    onVisibilityChange(childDoc.hidden || childDoc.visibilityState === "hidden");
  };

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    childDoc.removeEventListener("visibilitychange", handleVisibilityChange);
    child.removeEventListener("pagehide", handleChildUnload);
    child.removeEventListener("beforeunload", handleChildUnload);
    window.removeEventListener("pagehide", handleParentUnload);
    window.removeEventListener("beforeunload", handleParentUnload);
    stopMirroring();
    if (!child.closed) {
      child.close();
    }
  };

  function handleChildUnload() {
    if (disposed) return;
    cleanup();
    onUserClose();
  }

  function handleParentUnload() {
    cleanup();
  }

  childDoc.addEventListener("visibilitychange", handleVisibilityChange);
  child.addEventListener("pagehide", handleChildUnload);
  child.addEventListener("beforeunload", handleChildUnload);
  window.addEventListener("pagehide", handleParentUnload);
  window.addEventListener("beforeunload", handleParentUnload);

  return {
    window: child,
    container,
    popups,
    cleanup,
  };
}

export function TeamWindow({
  onClose,
  title,
  persistent = false,
  focusKey,
  children,
}: {
  onClose: () => void;
  title: string;
  persistent?: boolean;
  focusKey?: string;
  children: React.ReactNode;
}) {
  const onCloseRef = useRef(onClose);

  const [popout, setPopout] = useState<OfficePopoutHandle | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const handleRef = useRef<OfficePopoutHandle | null>(null);

  const attempt = useRef(0);
  // oxlint-disable-next-line compose/no-manual-memo -- The layout effect owns a native window and must reopen it only when its title changes.
  const mountPopout = useCallback(async () => {
    const ticket = ++attempt.current;
    const frameName = `${TEAM_POPOUT_FRAME_NAME}:${++openedTeamPopouts}`;
    if (window.desktopBridge) {
      try {
        await window.desktopBridge.allowThreadPopout(frameName);
      } catch {
        if (ticket === attempt.current) setBlocked(true);
        return;
      }
      if (ticket !== attempt.current) return;
    }
    handleRef.current?.cleanup();
    const handle = openOfficePopoutWindow(
      frameName,
      title + " · Compose",
      () => {
        handleRef.current = null;
        setPopout(null);
        onCloseRef.current();
      },
      (hidden) => {
        setMinimized(hidden);
      },
    );
    if (handle === null) {
      handleRef.current = null;
      setBlocked(true);
      return null;
    }
    handleRef.current = handle;
    setBlocked(false);
    setMinimized(
      handle.window.document.hidden || handle.window.document.visibilityState === "hidden",
    );
    setPopout(handle);
    return handle;
  }, [title]);

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Update the callback used by the native window close listener.
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Open the native window on mount and release it on cleanup.
  useLayoutEffect(() => {
    void mountPopout();
    return () => {
      attempt.current++;
      handleRef.current?.cleanup();
      handleRef.current = null;
      setPopout(null);
    };
  }, [mountPopout]);

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Focus the native window in response to a separate window’s event.
  useLayoutEffect(() => {
    if (!focusKey) return;
    const focus = (event: Event) => {
      if ((event as CustomEvent<string>).detail === focusKey) handleRef.current?.window.focus();
    };
    window.addEventListener("compose:open-company", focus);
    return () => window.removeEventListener("compose:open-company", focus);
  }, [focusKey]);

  if (blocked) {
    return (
      <div
        className="fixed inset-4 z-50 flex flex-col overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-2xl"
        role="dialog"
        aria-label={title}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2 text-sm font-medium">
            <span>{title}</span>
            <span className="text-xs text-muted-foreground">
              <T>The pop-out window was blocked. Showing Teams here.</T>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void mountPopout()}>
              <T>Pop out window</T>
            </Button>
            <Button size="sm" variant="ghost" onClick={onClose}>
              <T>Close</T>
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
    );
  }

  if (popout === null || (!persistent && minimized)) {
    return null;
  }

  return createPortal(
    <OwnerWindowContext value={popout.window}>
      <PortalContainerContext value={popout.popups}>{children}</PortalContainerContext>
    </OwnerWindowContext>,
    popout.container,
  );
}
