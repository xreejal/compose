const marks = {
  write: "M3 20 6 14 17 3q1-1 2 0l2 2q1 1 0 2L10 18 3 20ZM15 5l4 4M14 20h7",
  teams:
    "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20a7 7 0 0 1 14 0M16 5a3.5 3.5 0 0 1 0 7M18 14q4 1 4 6",
  review:
    "M6 7v10m12 0v-7q0-5-5-5h-2m3-3-3 3 3 3M8.5 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm0 14a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm12 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  settings:
    "M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm6 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  issues: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 8v5m0 3v.3",
  usage: "M3 17a10 10 0 1 1 18 0M12 14l5-6M5 20h14",
  folder: "M3 6a2 2 0 0 1 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2ZM3 10h18",
  archive: "M3 4h18v4H3ZM5 8v12h14V8M10 12h4",
};

export function WorkspaceGlyph({
  name,
  className = "size-4",
}: {
  name: keyof typeof marks;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={marks[name]} />
    </svg>
  );
}
