import { Lock } from "lucide-react";
import { useT } from "@/i18n";

export function PaywallNotice() {
  const t = useT();
  return (
    <div className="mx-auto max-w-xl rounded-[14px] border border-line bg-surface p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface-2">
        <Lock className="h-6 w-6 text-petrol" />
      </div>
      <h2 className="font-display text-2xl font-bold text-ink">{t.paywall.title}</h2>
      <p className="mt-2 text-sm text-ink-soft">{t.paywall.body}</p>
      <p className="mt-4 text-xs text-ink-soft">{t.paywall.soon}</p>
    </div>
  );
}
