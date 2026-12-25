import { useEffect } from "react";
import { useNowMinute } from "../hooks/useNowMinute";

export function useNotebookTime() {
  return new Date(useNowMinute() + ":00Z");
}

export function NotebookAmbience() {
  const now = useNotebookTime();
  const hour = now.getHours() + now.getMinutes() / 60;
  // Warm up from 5–9 pm, hold overnight, and cool down from 5–8 am.
  const warmth = hour < 12 ? (8 - hour) / 3 : (hour - 17) / 4;
  const amount = Math.min(1, Math.max(0, warmth));

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Mirror the local clock into the document palette, including portaled menus.
  useEffect(() => {
    const style = document.documentElement.style;
    style.setProperty("--evening", amount * 100 + "%");
    return () => {
      style.removeProperty("--evening");
    };
  }, [amount]);

  // oxlint-disable-next-line compose/no-unreasoned-state-sync -- Respond to native contenteditable input without rendering the app on every keystroke.
  useEffect(() => {
    const root = document.documentElement;
    const reveal = () => {
      delete root.dataset.writing;
      document.removeEventListener("pointermove", reveal);
    };
    const write = (event: Event) => {
      if (
        !(event.target instanceof HTMLElement) ||
        !event.target.matches('[data-slot="composer-shell"] .composer-tiptap:focus')
      )
        return;
      if (!event.target.textContent?.trim()) return reveal();
      root.dataset.writing = "";
      document.addEventListener("pointermove", reveal, { once: true });
    };
    const navigate = (event: KeyboardEvent) => {
      if (["Tab", "Escape", "Enter"].includes(event.key) || event.metaKey || event.ctrlKey)
        reveal();
    };
    document.addEventListener("input", write, true);
    document.addEventListener("keydown", navigate, true);
    document.addEventListener("focusout", reveal, true);
    document.addEventListener("pointerdown", reveal, true);
    return () => {
      reveal();
      document.removeEventListener("input", write, true);
      document.removeEventListener("keydown", navigate, true);
      document.removeEventListener("focusout", reveal, true);
      document.removeEventListener("pointerdown", reveal, true);
    };
  }, []);
  return null;
}
