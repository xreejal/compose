import { useGT } from "gt-react";

export function LearningComposerActions({
  active,
  canInsert,
  onInsert,
  onExit,
}: {
  active: boolean;
  canInsert: boolean;
  onInsert: (text: string) => void;
  onExit: () => void;
}) {
  const gt = useGT();
  if (!active) return null;
  const buttonClass =
    "rounded px-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset";
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-2 text-xs text-primary">
      <span role="status">{gt`Learning mode`}</span>
      {canInsert && (
        <>
          <button
            type="button"
            className={buttonClass}
            onClick={() =>
              onInsert(gt`Help me debug: I expected … but observed …. Start with a small hint.`)
            }
          >{gt`Debug with me`}</button>
          <button
            type="button"
            className={buttonClass}
            onClick={() =>
              onInsert(
                gt`Trace this through the code one step at a time, linking to relevant source.`,
              )
            }
          >{gt`Trace this`}</button>
        </>
      )}
      <button
        type="button"
        className={buttonClass}
        aria-label={gt`Exit learning mode`}
        onClick={onExit}
      >{gt`Exit`}</button>
    </div>
  );
}
