import { useEffect, useId, useRef, type ComponentType } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import clsx from "clsx";
import { useClickOutside } from "../../hooks/useClickOutside";

type DropdownLink = {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

type Props = {
  label: string;
  links: DropdownLink[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isLinkActive: (to: string) => boolean;
  /**
   * The panel wears the same glass as the bar it hangs from: the translucent pill at the top of
   * the home page, the frosted bar everywhere else. A solid panel under a see-through bar read
   * as a different component.
   */
  heroOverlay: boolean;
};

/**
 * One desktop dropdown of the bar (Team, Media).
 *
 * ⚠️ The glass only blurs because NO ancestor has its own `backdrop-filter`. An element with one
 * becomes a backdrop root, and a blurred child inside it samples only that ancestor — the panel
 * turns plainly translucent, with the page sharp behind it. The bar therefore keeps its blur on a
 * `::before` layer (see Navbar), never on the element that contains this panel.
 */
export function NavDropdown({ label, links, open, onOpenChange, isLinkActive, heroOverlay }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const active = links.some((l) => isLinkActive(l.to));

  useClickOutside(rootRef, () => onOpenChange(false), open);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      onOpenChange(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-nav-active={active || undefined}
        className={clsx(
          "flex items-center gap-1 px-2 min-[1400px]:px-3 whitespace-nowrap py-1.5 rounded-lg text-base font-semibold tracking-wide transition-all duration-150 active:scale-95",
          active || open
            ? "text-surface-100"
            : "text-surface-400 hover:bg-surface-800/60 hover:text-surface-200",
        )}
      >
        {label}
        <ChevronDown className={clsx("w-3.5 h-3.5 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        // Centring lives on the wrapper, the entrance animation on the panel: both set `transform`,
        // and on one element the animation would cancel the centring for its whole duration.
        <div className="absolute left-1/2 -translate-x-1/2 top-full mt-3 z-10">
          <div
            id={panelId}
            className={clsx(
              // Hug the content: a fixed width left the short labels in its left half, so a panel
              // centred on its button still read as hanging to the left, under the next tab.
              "animation-fade-in w-max p-1.5 rounded-2xl border backdrop-blur-md shadow-xl shadow-black/25",
              heroOverlay
                ? "bg-surface-950/45 border-white/12"
                : "bg-surface-900/80 border-surface-800",
            )}
          >
            {links.map((link) => {
              const current = isLinkActive(link.to);
              const Icon = link.icon;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  aria-current={current ? "page" : undefined}
                  onClick={() => onOpenChange(false)}
                  className={clsx(
                    // Right padding wider than the left: the icon tile already gives the left
                    // side visual weight, and equal padding left the text off-centre.
                    "group flex items-center gap-3 pl-2.5 pr-5 py-2 rounded-xl text-[15px] font-semibold transition-colors",
                    current
                      ? "bg-surface-800/60 text-surface-100"
                      : "text-surface-200 hover:bg-surface-800/60 hover:text-surface-100",
                  )}
                >
                  <span
                    className={clsx(
                      "grid place-items-center w-8 h-8 rounded-lg shrink-0 transition-colors",
                      current
                        ? "bg-primary-400 text-surface-950"
                        : "bg-primary-400/15 text-primary-400 group-hover:bg-primary-400 group-hover:text-surface-950",
                    )}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                  </span>
                  {link.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
