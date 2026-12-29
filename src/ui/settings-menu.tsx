"use client";

import { Menu, X } from "lucide-react";
import { useId, useRef } from "react";

import { buttonVariants } from "./button";
import { cn } from "./cn";
import { Icon } from "./icon";

/**
 * The settings menu of the shell: a native modal `<dialog>`, a bottom sheet
 * on phones and a panel under the header from `md` up. The trigger is a
 * menu icon on phones and shows `summary` (the language and theme) from
 * `md` up. Following a link inside closes it; Escape and a click outside
 * close it too.
 */
export function SettingsMenu({
  label,
  closeLabel,
  summary,
  children,
}: {
  /** The menu's name, on the trigger and as the panel's heading. */
  label: string;
  closeLabel: string;
  summary?: React.ReactNode;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  function close() {
    dialog.current?.close();
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "md:w-auto md:px-3",
        )}
      >
        <span className="sr-only">{label}</span>
        <Icon icon={Menu} className="md:hidden" />
        {summary && (
          <span className="hidden items-center gap-2 text-fg-secondary md:flex">
            {summary}
          </span>
        )}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={(event) => {
          const target = event.target as Element;
          if (target === dialog.current || target.closest("a")) close();
        }}
        className={cn(
          "mt-auto mb-0 w-full max-w-full rounded-t-xl border border-border bg-surface text-fg shadow-lg backdrop:bg-scrim",
          "md:mt-bar md:mr-4 md:mb-auto md:ml-auto md:max-w-xs md:rounded-lg",
        )}
      >
        <div className="flex flex-col gap-6 p-4">
          <div className="flex items-center justify-between gap-4">
            <h2 id={titleId} className="text-h2">
              {label}
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={closeLabel}
              className={buttonVariants({ variant: "ghost", size: "icon" })}
            >
              <Icon icon={X} />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}

/** A titled group inside the settings menu. */
export function MenuSection({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn("flex flex-col gap-2", className)}
    >
      <h3 id={id} className="text-caption font-medium text-muted">
        {title}
      </h3>
      {children}
    </section>
  );
}
