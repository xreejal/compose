import { useEffect, useRef } from "react";
import {
  composerDraftHasUserContent,
  useComposerDraftStore,
  type ComposerThreadTarget,
} from "../../composerDraftStore";
import { observeResize } from "../../lib/observeResize";
import { usePaperDust } from "../../usePaperDust";

export function PaperDust({ target }: { target: ComposerThreadTarget }) {
  const [settings] = usePaperDust();
  const writing = useComposerDraftStore((store) =>
    composerDraftHasUserContent(store.getComposerDraft(target)),
  );
  const ref = useRef<HTMLCanvasElement>(null);
  const { enabled, density, visibility, interactive } = settings;

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Own the canvas, animation clock and pointer subscription only for an empty draft.
  useEffect(() => {
    const canvas = ref.current;
    const doc = canvas?.ownerDocument;
    const view = doc?.defaultView;
    const ctx = canvas?.getContext("2d");
    if (!enabled || writing || !canvas || !doc || !view || !ctx) return;
    const reduced = view.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0,
      height = 0,
      frame = 0,
      last = 0,
      time = 0;
    let pointer: { x: number; y: number } | null = null;
    const motes: { x: number; y: number; phase: number; radius: number; dx: number; dy: number }[] =
      [];
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch" || reduced.matches) return;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left,
        y = event.clientY - bounds.top;
      pointer =
        x >= 0 && y >= 0 && x < bounds.width && y < bounds.height
          ? { x: (x * width) / bounds.width, y: (y * height) / bounds.height }
          : null;
    };
    const leave = () => {
      pointer = null;
    };
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const mote of motes) {
        const x = mote.x * width + Math.sin(time * 0.28 + mote.phase) * 9;
        const y = mote.y * height + Math.cos(time * 0.33 + mote.phase) * 7;
        const dx = pointer ? x - pointer.x : 0,
          dy = pointer ? y - pointer.y : 0;
        const push = pointer ? 2.6 * Math.max(0, 1 - Math.hypot(dx, dy) / 115) ** 2 : 0;
        mote.dx += (dx * push - mote.dx) * 0.14;
        mote.dy += (dy * push - mote.dy) * 0.14;
        ctx.globalAlpha = 0.42 + 0.56 * mote.radius;
        ctx.beginPath();
        ctx.arc(x + mote.dx, y + mote.dy, 0.55 + mote.radius * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    const tick = (now: number) => {
      if (now - last >= 1000 / 30 - 0.5) {
        time += Math.min(0.06, (now - last) / 1000);
        if (Math.floor(now / 60000) !== Math.floor(last / 60000))
          ctx.fillStyle = view.getComputedStyle(canvas).color;
        last = now;
        draw();
      }
      frame = view.requestAnimationFrame(tick);
    };
    const sync = () => {
      view.cancelAnimationFrame(frame);
      leave();
      if (!doc.hidden && doc.hasFocus() && !reduced.matches && width && height) {
        frame = view.requestAnimationFrame(tick);
      }
    };
    const stopObserving = observeResize(canvas, () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(view.devicePixelRatio, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.fillStyle = view.getComputedStyle(canvas).color;
      const count = Math.max(0, Math.min(500, Math.round((width * height * density) / 125000)));
      motes.length = Math.min(motes.length, count);
      while (motes.length < count) {
        motes.push({
          x: Math.random(),
          y: Math.random(),
          phase: Math.random() * Math.PI * 2,
          radius: Math.random(),
          dx: 0,
          dy: 0,
        });
      }
      draw();
      sync();
    });
    if (interactive) view.addEventListener("pointermove", move);
    doc.addEventListener("pointerleave", leave);
    doc.addEventListener("visibilitychange", sync);
    view.addEventListener("blur", sync);
    view.addEventListener("focus", sync);
    reduced.addEventListener("change", sync);
    return () => {
      stopObserving();
      view.cancelAnimationFrame(frame);
      view.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerleave", leave);
      doc.removeEventListener("visibilitychange", sync);
      view.removeEventListener("blur", sync);
      view.removeEventListener("focus", sync);
      reduced.removeEventListener("change", sync);
    };
  }, [enabled, writing, density, interactive]);

  return enabled ? (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="paper-dust pointer-events-none absolute inset-0 size-full"
      style={{ opacity: writing ? 0 : visibility / 100 }}
    />
  ) : null;
}
