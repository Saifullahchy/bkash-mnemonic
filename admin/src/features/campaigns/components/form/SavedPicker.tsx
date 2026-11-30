"use client";

import { forwardRef, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { fieldBox } from "@/components/ui/Input";
import { MaskIcon } from "@/components/ui/MaskIcon";
import { cn } from "@/lib/cn";
import { merchantNameKey } from "../../types";
import { MerchantTile } from "../MerchantTile";

export interface SavedOption {
  id: string;
  name: string;
  /** Second line, e.g. a merchant's category. */
  detail?: string;
  /** Shows a logo tile (or the initial) before the name. */
  logoUrl?: string | null;
}

interface SavedPickerProps {
  id: string;
  value: string;
  options: SavedOption[];
  /** What a new value is, for "Add … as a new merchant". */
  noun: string;
  placeholder: string;
  withTile?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  onPick: (option: SavedOption) => void;
  onBlur?: () => void;
}

/**
 * Text field with saved suggestions (merchants, categories): typing filters them,
 * picking one fills it in. A value that isn't saved yet is saved with the campaign.
 * Matching ignores case and extra spaces. Keyboard: ↑/↓, Enter to pick, Esc to close.
 */
export const SavedPicker = forwardRef<HTMLInputElement, SavedPickerProps>(function SavedPicker(
  { id, value, options, noun, placeholder, withTile, invalid, disabled, onChange, onPick, onBlur },
  ref,
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const query = merchantNameKey(value);
  const matches = options.filter((o) => merchantNameKey(o.name).includes(query));
  const exact = options.some((o) => merchantNameKey(o.name) === query);
  const showNew = query.length > 0 && !exact;
  const optionCount = matches.length + (showNew ? 1 : 0);
  const listOpen = open && optionCount > 0;

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const pick = (option: SavedOption) => {
    onPick(option);
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (optionCount ? (i + step + optionCount) % optionCount : 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      const option = matches[active];
      if (option) pick(option);
      else setOpen(false);
    } else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={cn(fieldBox, "h-12", listOpen && "border-[#e2136e] bg-white")}>
      <input
        ref={ref}
        id={id}
        value={value}
        disabled={disabled}
        autoComplete="off"
        placeholder={placeholder}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listOpen}
        aria-controls={listId}
        aria-activedescendant={listOpen ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent leading-[normal] outline-none placeholder:font-normal placeholder:text-[#8e8589] disabled:cursor-not-allowed"
      />
      <MaskIcon
        src="/images/icons/chevron-down.svg"
        size={18}
        className={cn("shrink-0 text-[#8e8589] transition-transform", open && "rotate-180")}
      />

      {listOpen && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="scrollbar-pink border-line absolute top-full left-0 z-40 mt-1.5 max-h-72 w-full overflow-y-auto rounded-xl border bg-white p-1 shadow-[0_12px_24px_rgb(74_25_48/0.12)]"
        >
          {matches.map((o, i) => {
            const selected = merchantNameKey(o.name) === query;
            return (
              <li
                key={o.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={selected}
                onPointerEnter={() => setActive(i)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(o)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 leading-[normal]",
                  i === active && "bg-[#f7f5f6]",
                )}
              >
                {withTile && (
                  <MerchantTile
                    name={o.name}
                    logoUrl={o.logoUrl ?? null}
                    className="size-8 text-sm"
                  />
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span
                    className={cn(
                      "truncate text-sm",
                      selected ? "font-semibold text-[#b70d57]" : "text-ink font-medium",
                    )}
                  >
                    {o.name}
                  </span>
                  {o.detail && <span className="text-subtle truncate text-xs">{o.detail}</span>}
                </span>
                {selected && (
                  <MaskIcon src="/images/icons/check-16.svg" size={16} className="text-[#e2136e]" />
                )}
              </li>
            );
          })}
          {showNew && (
            <li
              id={`${listId}-${matches.length}`}
              role="option"
              aria-selected={false}
              onPointerEnter={() => setActive(matches.length)}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setOpen(false)}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm leading-[normal] font-semibold text-[#e2136e]",
                active === matches.length && "bg-[#fce7f0]",
              )}
            >
              <span
                className={cn(
                  "grid shrink-0 place-items-center rounded-lg bg-[#fce7f0]",
                  withTile ? "size-8" : "size-6",
                )}
              >
                <Plus className="size-4" aria-hidden />
              </span>
              <span className="truncate">
                Add “{value.trim()}” as a new {noun}
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
});
