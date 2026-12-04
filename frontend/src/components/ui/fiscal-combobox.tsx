import { Check, ChevronsUpDown, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type ComboboxOption = {
  value: string;
  label: string;
  /** Secondary line (taux, loi…) */
  hint?: string;
  keywords?: string;
};

type FiscalComboboxProps = {
  value: string;
  onChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder: string;
  searchPlaceholder: string;
  emptyLabel: string;
  disabled?: boolean;
  className?: string;
  allowClear?: boolean;
};

export function FiscalCombobox({
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyLabel,
  disabled,
  className,
  allowClear = true,
}: FiscalComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((item) => item.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex h-11 w-full items-center justify-between gap-2 rounded-[8px] border border-line bg-surface px-3 text-start text-sm text-ink outline-none transition hover:border-teal/50 focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:opacity-50",
            className,
          )}
          aria-expanded={open}
        >
          <span className={cn("min-w-0 flex-1 truncate", !selected && "text-ink-soft")}>
            {selected ? (
              <>
                <span className="font-semibold">{selected.label}</span>
                {selected.hint ? (
                  <span className="ms-2 text-xs font-normal text-ink-soft">{selected.hint}</span>
                ) : null}
              </>
            ) : (
              placeholder
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-ink-soft">
            {allowClear && value ? (
              <span
                role="button"
                tabIndex={0}
                className="rounded p-0.5 hover:bg-surface-2 hover:text-ink"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onChange("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    event.stopPropagation();
                    onChange("");
                  }
                }}
              >
                <X className="h-3.5 w-3.5" />
              </span>
            ) : null}
            <ChevronsUpDown className="h-4 w-4 opacity-60" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[16rem] p-0" align="start">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyLabel}</CommandEmpty>
            <CommandGroup>
              {options.map((item) => (
                <CommandItem
                  key={item.value || "__empty__"}
                  value={`${item.value} ${item.label} ${item.hint || ""} ${item.keywords || ""}`}
                  onSelect={() => {
                    onChange(item.value === value ? "" : item.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "me-2 h-4 w-4 shrink-0",
                      value === item.value ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.label}</span>
                    {item.hint ? (
                      <span className="block truncate text-xs text-ink-soft">{item.hint}</span>
                    ) : null}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

type FiscalMultiComboboxProps = {
  values: string[];
  onChange: (values: string[]) => void;
  options: ComboboxOption[];
  placeholder: string;
  searchPlaceholder: string;
  emptyLabel: string;
  addLabel: string;
  disabled?: boolean;
};

export function FiscalMultiCombobox({
  values,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyLabel,
  addLabel,
  disabled,
}: FiscalMultiComboboxProps) {
  const [open, setOpen] = useState(false);
  const selectedSet = useMemo(() => new Set(values), [values]);
  const selectedOptions = options.filter((item) => selectedSet.has(item.value));

  return (
    <div className="space-y-2">
      {selectedOptions.length ? (
        <div className="flex flex-wrap gap-1.5">
          {selectedOptions.map((item) => (
            <button
              key={item.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(values.filter((code) => code !== item.value))}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-teal/30 bg-teal/10 px-2.5 py-1 text-xs font-bold text-petrol"
            >
              <span className="truncate">{item.label}</span>
              {item.hint ? <span className="font-semibold text-ink-soft">· {item.hint}</span> : null}
              <X className="h-3 w-3 shrink-0 opacity-70" />
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-ink-soft">{placeholder}</p>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-dashed border-line px-3 text-xs font-bold text-petrol hover:border-teal disabled:opacity-50"
          >
            <ChevronsUpDown className="h-3.5 w-3.5" />
            {addLabel}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(24rem,90vw)] p-0" align="start">
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList>
              <CommandEmpty>{emptyLabel}</CommandEmpty>
              <CommandGroup>
                {options.map((item) => {
                  const active = selectedSet.has(item.value);
                  return (
                    <CommandItem
                      key={item.value}
                      value={`${item.value} ${item.label} ${item.hint || ""} ${item.keywords || ""}`}
                      onSelect={() => {
                        onChange(
                          active
                            ? values.filter((code) => code !== item.value)
                            : [...values, item.value],
                        );
                      }}
                    >
                      <Check
                        className={cn(
                          "me-2 h-4 w-4 shrink-0",
                          active ? "opacity-100" : "opacity-0",
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{item.label}</span>
                        {item.hint ? (
                          <span className="block truncate text-xs text-ink-soft">{item.hint}</span>
                        ) : null}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
