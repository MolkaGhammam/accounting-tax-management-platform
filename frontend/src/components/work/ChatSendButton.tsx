import { Send } from "lucide-react";

export function ChatSendButton({
  draft,
  loading,
  label,
  locale,
  onSubmit,
}: {
  draft: string;
  loading: boolean;
  label: string;
  locale: "ar" | "fr";
  onSubmit: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSubmit}
      disabled={loading || !draft.trim()}
      className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-teal text-white shadow-[0_10px_24px_rgba(31,138,125,0.25)] transition hover:bg-petrol disabled:cursor-not-allowed disabled:opacity-50"
      aria-label={label}
    >
      {loading ? (
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
          aria-hidden="true"
        />
      ) : (
        <Send className={`h-5 w-5 ${locale === "ar" ? "" : "rotate-180"}`} aria-hidden="true" />
      )}
    </button>
  );
}
