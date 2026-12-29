"use client";

import { useId, useRef, useState } from "react";

import { cn } from "./cn";

export interface TabItem {
  id: string;
  label: string;
  /** A count shown beside the label, e.g. the number of rows in the panel. */
  count?: number;
  panel: React.ReactNode;
}

/**
 * Tabs under a page's header (WAI-ARIA tabs pattern): the arrow keys, Home
 * and End move between tabs and select them, Tab moves into the panel. The
 * row scrolls sideways when it doesn't fit. Hidden panels stay mounted, so
 * what was typed in them survives switching.
 */
export function Tabs({
  label,
  items,
  className,
}: {
  label: string;
  items: TabItem[];
  className?: string;
}) {
  const base = useId();
  const [selected, setSelected] = useState(items[0]?.id);
  const tabs = useRef(new Map<string, HTMLButtonElement>());

  function select(index: number) {
    const item = items[(index + items.length) % items.length];
    if (!item) return;
    setSelected(item.id);
    tabs.current.get(item.id)?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: items.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-6 overflow-x-auto border-b border-border"
      >
        {items.map((item, index) => {
          const current = item.id === selected;
          return (
            <button
              key={item.id}
              ref={(node) => {
                if (node) tabs.current.set(item.id, node);
                else tabs.current.delete(item.id);
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${item.id}`}
              aria-selected={current}
              aria-controls={`${base}-panel-${item.id}`}
              tabIndex={current ? 0 : -1}
              onClick={() => setSelected(item.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "-mb-px flex min-h-touch shrink-0 items-center gap-2 border-b-2 text-label whitespace-nowrap transition-colors duration-150 ease-out md:min-h-control",
                current
                  ? "border-fg text-fg"
                  : "border-transparent text-fg-secondary hover:text-fg",
              )}
            >
              {item.label}
              {item.count !== undefined && (
                <span className="rounded-sm bg-surface-hover px-1 text-caption text-fg-secondary">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {items.map((item) => (
        <div
          key={item.id}
          role="tabpanel"
          id={`${base}-panel-${item.id}`}
          aria-labelledby={`${base}-tab-${item.id}`}
          hidden={item.id !== selected}
          className="flex min-w-0 flex-col gap-6"
        >
          {item.panel}
        </div>
      ))}
    </div>
  );
}
