import type { SVGProps } from "react";

import type { ProviderIcon } from "@compose/provider-core/client";

import { cn } from "~/lib/utils";

export function ProviderPackageIcon({
  icon,
  className,
  ...props
}: { readonly icon: ProviderIcon } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox={icon.viewBox}
      fill="currentColor"
      data-provider-package-icon
      className={cn("fill-current", className)}
    >
      {icon.paths.map((path) => (
        <path
          key={path.d}
          d={path.d}
          fillRule={path.fillRule}
          fill="currentColor"
          fillOpacity={path.fill ? 0.35 : undefined}
          data-icon-detail={path.fill ? true : undefined}
        />
      ))}
    </svg>
  );
}
