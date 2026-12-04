import { Link, Navigate } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { CompanyPermission } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePortal } from "./portal-context";

export function PortalPermissionGate({
  anyOf,
  children,
}: {
  anyOf: CompanyPermission[];
  children: React.ReactNode;
}) {
  const { hasPermission } = usePortal();
  if (!hasPermission(...anyOf)) {
    return <Navigate to="/portal" replace />;
  }
  return <>{children}</>;
}

export function ReviewBadge({
  status,
  locale,
}: {
  status: string;
  locale: "ar" | "fr";
}) {
  const labels: Record<string, { fr: string; ar: string; className: string }> = {
    pending_review: {
      fr: "En attente",
      ar: "قيد المراجعة",
      className: "bg-amber-50 text-amber-800",
    },
    approved: {
      fr: "Approuvé",
      ar: "معتمد",
      className: "bg-emerald-50 text-emerald-700",
    },
    rejected: {
      fr: "Rejeté",
      ar: "مرفوض",
      className: "bg-rose-50 text-rose-700",
    },
    applied_to_payroll: {
      fr: "Appliqué",
      ar: "مطبّق على الأجر",
      className: "bg-sky-50 text-sky-700",
    },
    uploaded: {
      fr: "Déposé",
      ar: "مرفوع",
      className: "bg-slate-100 text-slate-700",
    },
  };
  const meta = labels[status] || labels.pending_review;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.className}`}>
      {locale === "fr" ? meta.fr : meta.ar}
    </span>
  );
}

export function EmployeeSelect({
  employees,
  value,
  onChange,
  locale,
  required = true,
}: {
  employees: Array<{ id: string; firstName: string; lastName: string }>;
  value: string;
  onChange: (id: string) => void;
  locale: "ar" | "fr";
  required?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-bold text-ink-soft">
        {locale === "fr" ? "Employé" : "الموظف"}
        {!required ? (locale === "fr" ? " (optionnel)" : " (اختياري)") : ""}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-sm"
        required={required}
      >
        <option value="">{locale === "fr" ? "Sélectionner…" : "اختر…"}</option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>
            {e.firstName} {e.lastName}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PortalPageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-ink-soft">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-[14px] border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-ink-soft">
      {message}
    </div>
  );
}

const DOC_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

function isAllowedDocFile(file: File) {
  const name = file.name.toLowerCase();
  const okExt = name.endsWith(".pdf") || name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".png");
  const okMime =
    !file.type ||
    file.type === "application/pdf" ||
    file.type === "image/jpeg" ||
    file.type === "image/png";
  return okExt && okMime;
}

export function FileDropZone({
  file,
  onFile,
  locale,
  required = false,
  maxMb = 10,
  label,
}: {
  file: File | null;
  onFile: (file: File | null) => void;
  locale: "ar" | "fr";
  required?: boolean;
  maxMb?: number;
  label?: string;
}) {
  const fr = locale === "fr";
  const [dragging, setDragging] = useState(false);
  const inputId = useId();

  function acceptFile(next: File | null) {
    if (!next) {
      onFile(null);
      return;
    }
    if (!isAllowedDocFile(next)) {
      toast.error(fr ? "Formats acceptés : PDF, JPG, PNG." : "الصيغ المقبولة: PDF، JPG، PNG.");
      return;
    }
    if (next.size > maxMb * 1024 * 1024) {
      toast.error(
        fr ? `Fichier trop volumineux (${maxMb} Mo max)` : `الملف كبير جداً (${maxMb} ميغابايت كحد أقصى)`,
      );
      return;
    }
    onFile(next);
  }

  return (
    <div className="sm:col-span-2">
      <span className="mb-1 block text-xs font-bold text-ink-soft">
        {label || (fr ? "Fichier" : "الملف")}
      </span>
      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0] || null;
          acceptFile(dropped);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed px-4 py-8 text-center transition-colors",
          dragging ? "border-teal bg-teal/10" : "border-line bg-surface-2/30 hover:border-teal/50",
        )}
      >
        <input
          id={inputId}
          type="file"
          accept={DOC_ACCEPT}
          required={required && !file}
          className="sr-only"
          onChange={(e) => acceptFile(e.target.files?.[0] || null)}
        />
        <span className="text-sm font-bold text-ink">
          {file
            ? file.name
            : fr
              ? "Glissez-déposez un fichier ici"
              : "اسحب وأفلت ملفاً هنا"}
        </span>
        <span className="text-xs text-ink-soft">
          {fr
            ? `ou cliquez pour parcourir — PDF / JPG / PNG · ${maxMb} Mo max`
            : `أو انقر للتصفح — PDF / JPG / PNG · ${maxMb} ميغابايت كحد أقصى`}
        </span>
      </label>
      {file ? (
        <button
          type="button"
          onClick={() => onFile(null)}
          className="mt-1 text-xs font-semibold text-rose-700 hover:underline"
        >
          {fr ? "Retirer le fichier" : "إزالة الملف"}
        </button>
      ) : null}
    </div>
  );
}

export function BackToEmployees({ locale }: { locale: "ar" | "fr" }) {
  return (
    <Link to="/portal/employees" className="text-xs font-bold text-teal hover:underline">
      {locale === "fr" ? "← Retour aux employés" : "→ العودة إلى الموظفين"}
    </Link>
  );
}

export function PortalDeleteConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  pendingLabel,
  onConfirm,
  pending = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  pendingLabel: string;
  onConfirm: () => void;
  pending?: boolean;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-[min(100vw-2rem,22rem)] gap-0 overflow-hidden rounded-[18px] border-line p-0 sm:max-w-sm">
        <AlertDialogHeader className="space-y-2 px-5 pb-3 pt-5 text-start">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <Trash2 className="h-5 w-5" aria-hidden />
          </div>
          <AlertDialogTitle className="font-display text-lg font-extrabold text-ink">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-relaxed text-slate-500">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col-reverse gap-2 border-t border-line bg-slate-50/80 px-5 py-4 sm:flex-row sm:justify-end">
          <AlertDialogCancel
            disabled={pending}
            className="mt-0 h-10 rounded-[10px] border-line px-4 font-bold"
          >
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
            className="h-10 rounded-[10px] bg-rose-600 px-4 font-bold text-white hover:bg-rose-700 focus:ring-rose-500"
          >
            {pending ? pendingLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
