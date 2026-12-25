import type { ProjectIconColor } from "@compose/contracts";
import { cn } from "~/lib/utils";

const monogramSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function ProjectMonogram({
  text,
  className,
}: {
  readonly text: string;
  readonly color: ProjectIconColor;
  readonly className?: string | undefined;
}) {
  const single = Array.from(monogramSegmenter.segment(text)).length === 1;
  // Wrap the tile to avoid menu/button SVG margin trimming.
  return (
    <span
      aria-hidden="true"
      data-slot="project-monogram"
      className={cn("inline-flex size-4 shrink-0 items-center justify-center", className)}
    >
      <svg
        viewBox="0 0 16 16"
        className={cn(
          "size-full overflow-hidden rounded-[25%] font-sans select-none",
          "bg-foreground/[0.06] text-foreground ring-1 ring-inset ring-foreground/15",
        )}
      >
        <text
          x="8"
          y={single ? "11.1" : "10.7"}
          textAnchor="middle"
          fill="currentColor"
          className="font-sans"
          fontSize={single ? "9.25" : "7.25"}
          fontWeight="600"
          letterSpacing={single ? undefined : "0.02em"}
          textRendering="geometricPrecision"
        >
          {text}
        </text>
      </svg>
    </span>
  );
}
