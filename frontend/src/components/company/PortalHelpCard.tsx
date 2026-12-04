import { useMutation } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { usePortal } from "@/components/company/portal-context";
import { Headphones, helpCopy } from "@/components/company/portal-nav";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";

const dialogCopy = {
  fr: {
    title: "Message au comptable",
    description: "Décrivez votre question ou demande. Votre comptable recevra un e-mail avec votre message.",
    placeholder: "Votre message…",
    cancel: "Annuler",
    send: "Envoyer",
    sending: "Envoi…",
    empty: "Écrivez un message avant d'envoyer.",
    success: "Message envoyé à votre comptable.",
    error: "Impossible d'envoyer le message.",
  },
  ar: {
    title: "رسالة إلى المحاسب",
    description: "صف سؤالك أو طلبك. سيتلقى محاسبكم بريداً يتضمن رسالتكم.",
    placeholder: "رسالتكم…",
    cancel: "إلغاء",
    send: "إرسال",
    sending: "جار الإرسال…",
    empty: "اكتبوا رسالة قبل الإرسال.",
    success: "تم إرسال الرسالة إلى محاسبكم.",
    error: "تعذر إرسال الرسالة.",
  },
};

export function PortalHelpCard() {
  const { token, locale, portal } = usePortal();
  const help = helpCopy[locale];
  const c = dialogCopy[locale];
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");

  const send = useMutation({
    mutationFn: () => api.companyPortalContactAccountant(token, { message: message.trim() }),
    onSuccess: () => {
      toast.success(c.success);
      setMessage("");
      setOpen(false);
    },
    onError: (error: unknown) => {
      toast.error(translatePortalApiError(error, locale));
    },
  });

  return (
    <>
      <div className="mt-3 rounded-[14px] border border-teal/20 bg-teal/5 p-3">
        <div className="flex items-start gap-2">
          <Headphones className="mt-0.5 h-4 w-4 text-teal" aria-hidden="true" />
          <div>
            <p className="text-xs font-bold text-ink">{help.title}</p>
            <p className="mt-1 text-[11px] leading-5 text-ink-soft">{help.hint}</p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mt-2 inline-flex items-center gap-1.5 rounded-[8px] bg-white px-2.5 py-1.5 text-[11px] font-bold text-teal shadow-sm hover:bg-teal/5"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {help.action}
            </button>
          </div>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md border-line bg-surface sm:rounded-[14px]">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-extrabold text-ink">
              {c.title}
            </DialogTitle>
            <DialogDescription className="text-sm text-ink-soft">{c.description}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            {portal.loginEmail ? (
              <p className="text-xs text-ink-soft">
                {locale === "fr" ? "De :" : "من:"}{" "}
                <span className="font-semibold text-ink" dir="ltr">
                  {portal.loginEmail}
                </span>
              </p>
            ) : null}
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={c.placeholder}
              rows={5}
              maxLength={5000}
              className="min-h-[120px] w-full resize-y rounded-[10px] border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-teal"
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={send.isPending}
              className="min-h-10 rounded-[10px] border border-line px-4 text-sm font-bold text-ink hover:bg-[#f3f6f6]"
            >
              {c.cancel}
            </button>
            <button
              type="button"
              disabled={send.isPending}
              onClick={() => {
                if (!message.trim()) {
                  toast.error(c.empty);
                  return;
                }
                send.mutate();
              }}
              className="min-h-10 rounded-[10px] bg-petrol px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              {send.isPending ? c.sending : c.send}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
