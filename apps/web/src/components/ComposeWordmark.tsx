import type { SVGProps } from "react";

// Minimal monochrome geometric compose notebook mark.
export function ComposeWordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M5 4.5v15" />
      <path d="M9.5 7.5H19" />
      <path d="M9.5 12H17" />
      <path d="M9.5 16.5H14.5" />
    </svg>
  );
}
