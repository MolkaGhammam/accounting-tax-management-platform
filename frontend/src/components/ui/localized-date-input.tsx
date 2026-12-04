import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Locale = "ar" | "fr";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  locale: Locale;
};

/** Native date input with locale-aware empty placeholder (browser mask is often stuck on OS language). */
export function LocalizedDateInput({
  locale,
  className,
  value,
  ...props
}: Props) {
  const fr = locale === "fr";
  const empty = value == null || String(value).trim() === "";
  const mask = fr ? "jj/mm/aaaa" : "يوم/شهر/سنة";

  return (
    <div className={cn("relative", className)} dir="ltr">
      {empty ? (
        <span
          className="pointer-events-none absolute inset-y-0 start-0 end-9 z-[1] flex items-center text-sm text-ink-soft"
          aria-hidden="true"
        >
          {mask}
        </span>
      ) : null}
      <input
        type="date"
        lang={fr ? "fr-FR" : "ar-TN"}
        value={value}
        className={cn(
          "block h-full w-full min-w-0 appearance-none bg-transparent text-inherit outline-none",
          empty &&
            [
              "text-transparent caret-transparent",
              "[&::-webkit-datetime-edit]:text-transparent",
              "[&::-webkit-datetime-edit-fields-wrapper]:opacity-0",
              "[&::-webkit-datetime-edit-text]:text-transparent",
              "[&::-webkit-datetime-edit-month-field]:text-transparent",
              "[&::-webkit-datetime-edit-day-field]:text-transparent",
              "[&::-webkit-datetime-edit-year-field]:text-transparent",
            ].join(" "),
        )}
        {...props}
      />
    </div>
  );
}
