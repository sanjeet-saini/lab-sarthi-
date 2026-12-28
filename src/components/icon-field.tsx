import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
/** The input keeps its own label; the icon is only decoration. */
export function IconField({
  icon: Icon,
  children,
}: {
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <span className="icon-field">
      <Icon size={17} aria-hidden="true" />
      {children}
    </span>
  );
}
