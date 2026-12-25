import { T } from "gt-react";
import { useNotebookTime } from "../NotebookAmbience";

export function NotebookGreeting() {
  const now = useNotebookTime();
  const hour = now.getHours();
  return (
    <div className="flex flex-col items-center gap-1">
      <time
        className="notebook-date text-sm text-muted-foreground [@media(max-height:36rem)]:hidden"
        dateTime={now.toISOString()}
      >
        {now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
      </time>
      <h1 className="text-center font-normal text-2xl text-foreground tracking-tight sm:text-3xl">
        {hour < 12 ? <T>Good morning</T> : hour < 17 ? <T>Good afternoon</T> : <T>Good evening</T>}
      </h1>
    </div>
  );
}
