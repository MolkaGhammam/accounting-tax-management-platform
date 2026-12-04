import { ApiError } from "@/lib/api";

type PortalLocale = "ar" | "fr";

type Copy = { fr: string; ar: string };

const GENERIC: Copy = {
  fr: "Une erreur est survenue.",
  ar: "حدث خطأ.",
};

const BY_CODE: Record<string, Copy> = {
  UNEXPECTED_ERROR: GENERIC,
  COMPANY_ACCESS_INVALID: {
    fr: "E-mail ou mot de passe incorrect.",
    ar: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  },
  COMPANY_ACCESS_EXPIRED: {
    fr: "Cet accès a expiré. Contactez votre comptable.",
    ar: "انتهت صلاحية هذا الوصول. اتصل بمحاسبك.",
  },
  COMPANY_ACCESS_REVOKED: {
    fr: "Cet accès a été révoqué. Contactez votre comptable.",
    ar: "تم إلغاء هذا الوصول. اتصل بمحاسبك.",
  },
  COMPANY_ACCESS_DISABLED: {
    fr: "Cet accès n'est plus disponible. Contactez votre comptable.",
    ar: "هذا الوصول غير متاح. اتصل بمحاسبك.",
  },
  COMPANY_ACCESS_UNAVAILABLE: {
    fr: "Cet accès n'est plus disponible. Contactez votre comptable.",
    ar: "هذا الوصول غير متاح. اتصل بمحاسبك.",
  },
  COMPANY_PERMISSION_DENIED: {
    fr: "Accès non autorisé.",
    ar: "غير مصرح لكم بهذا الإجراء.",
  },
  VALIDATION_ERROR: {
    fr: "Paramètres invalides.",
    ar: "معاملات غير صالحة.",
  },
  NOT_FOUND: {
    fr: "Élément introuvable.",
    ar: "العنصر غير موجود.",
  },
  FILE_ERROR: {
    fr: "Fichier invalide.",
    ar: "ملف غير صالح.",
  },
  EMPTY_FILE: {
    fr: "Fichier vide.",
    ar: "الملف فارغ.",
  },
  FILE_TOO_LARGE: {
    fr: "Fichier trop volumineux (10 Mo max).",
    ar: "الملف كبير جداً (10 ميغابايت كحد أقصى).",
  },
  NOT_PENDING: {
    fr: "Cette soumission n'est plus en attente.",
    ar: "هذا الإرسال لم يعد قيد الانتظار.",
  },
  UNKNOWN_KIND: {
    fr: "Type de soumission inconnu.",
    ar: "نوع الإرسال غير معروف.",
  },
  EXPIRY_IN_PAST: {
    fr: "La date d'expiration doit être future.",
    ar: "يجب أن يكون تاريخ الانتهاء في المستقبل.",
  },
  WORKSPACE_INACTIVE: {
    fr: "Ce dossier n'est pas actif.",
    ar: "هذا الملف غير نشط.",
  },
  COMPANY_ACCESS_EXISTS: {
    fr: "Un accès actif existe déjà pour cette entreprise.",
    ar: "يوجد وصول نشط لهذه الشركة بالفعل.",
  },
  COMPANY_LOGIN_EMAIL_TAKEN: {
    fr: "Cet e-mail de connexion est déjà utilisé.",
    ar: "بريد الدخول هذا مستخدم بالفعل.",
  },
  MAIL_SEND_FAILED: {
    fr: "Impossible d'envoyer l'e-mail. Réessayez plus tard.",
    ar: "تعذر إرسال البريد. أعد المحاولة لاحقاً.",
  },
  COMPANY_ACCESS_CHANGED: {
    fr: "Cet accès a changé. Actualisez la page.",
    ar: "تغيّر هذا الوصول. حدّثوا الصفحة.",
  },
  PASSWORD_CHANGE_NOT_REQUIRED: {
    fr: "Aucun changement de mot de passe requis.",
    ar: "لا يلزم تغيير كلمة المرور.",
  },
  ACCOUNTANT_NOT_FOUND: {
    fr: "Comptable introuvable. Contactez le support.",
    ar: "المحاسب غير موجود. اتصل بالدعم.",
  },
  DUPLICATE_ABSENCE_DATE: {
    fr: "Une absence existe déjà pour cette date.",
    ar: "يوجد غياب مسجل في هذا التاريخ.",
  },
  DUPLICATE_HOLIDAY: {
    fr: "Ce jour férié existe déjà dans le calendrier.",
    ar: "هذه العطلة موجودة بالفعل في التقويم.",
  },
  DUPLICATE_HOLIDAY_WORKED: {
    fr: "Ce jour férié travaillé est déjà déclaré pour cet employé.",
    ar: "تم تصريح العمل في هذه العطلة لهذا الموظف مسبقاً.",
  },
  NOT_A_COMPANY_HOLIDAY: {
    fr: "Cette date n'est pas un jour férié du calendrier entreprise.",
    ar: "هذا التاريخ ليس عطلة رسمية في تقويم الشركة.",
  },
  REVIEW_LOCKED: {
    fr: "Cette saisie a déjà été traitée par le comptable et ne peut plus être modifiée.",
    ar: "تمت معالجة هذا الإدخال من قبل المحاسب ولم يعد قابلاً للتعديل.",
  },
  PAYROLL_PERIOD_CLOSED: {
    fr: "Cette période de paie est clôturée. Les saisies ne sont plus acceptées.",
    ar: "فترة الأجور هذه مغلقة. لم تعد الإدخالات مقبولة.",
  },
  PAYROLL_PERIOD_LOCKED: {
    fr: "Cette période de paie est verrouillée. Réouverture requise pour émettre une fiche.",
    ar: "فترة الأجور هذه مقفلة. يلزم إعادة الفتح لإصدار بطاقة خلاص.",
  },
};

/** Backend French messages keyed for finer-grained translation (same error code). */
const BY_MESSAGE: Record<string, Copy> = {
  "paramètres invalides.": {
    fr: "Paramètres invalides.",
    ar: "معاملات غير صالحة.",
  },
  "paramètres d'accès invalides.": {
    fr: "Paramètres d'accès invalides.",
    ar: "معاملات الوصول غير صالحة.",
  },
  "e-mail ou mot de passe invalide.": {
    fr: "E-mail ou mot de passe invalide.",
    ar: "البريد الإلكتروني أو كلمة المرور غير صالحة.",
  },
  "e-mail ou mot de passe incorrect.": {
    fr: "E-mail ou mot de passe incorrect.",
    ar: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  },
  "lien d'accès invalide ou identifiants incorrects.": {
    fr: "Lien d'accès invalide ou identifiants incorrects.",
    ar: "رابط الوصول أو بيانات الدخول غير صحيحة.",
  },
  "mot de passe invalide (6 caractères minimum).": {
    fr: "Mot de passe invalide (6 caractères minimum).",
    ar: "كلمة المرور غير صالحة (6 أحرف على الأقل).",
  },
  "message invalide.": {
    fr: "Message invalide.",
    ar: "الرسالة غير صالحة.",
  },
  "aucun paramètre à modifier.": {
    fr: "Aucun paramètre à modifier.",
    ar: "لا توجد معاملات للتعديل.",
  },
  "entreprise introuvable.": {
    fr: "Entreprise introuvable.",
    ar: "الشركة غير موجودة.",
  },
  "employé introuvable.": {
    fr: "Employé introuvable.",
    ar: "الموظف غير موجود.",
  },
  "absence introuvable.": {
    fr: "Absence introuvable.",
    ar: "الغياب غير موجود.",
  },
  "une absence existe déjà pour cette date.": {
    fr: "Une absence existe déjà pour cette date.",
    ar: "يوجد غياب مسجل في هذا التاريخ.",
  },
  "avance introuvable.": {
    fr: "Avance introuvable.",
    ar: "السلفة غير موجودة.",
  },
  "variable introuvable.": {
    fr: "Variable introuvable.",
    ar: "المتغير غير موجود.",
  },
  "document introuvable.": {
    fr: "Document introuvable.",
    ar: "المستند غير موجود.",
  },
  "soumission introuvable.": {
    fr: "Soumission introuvable.",
    ar: "الإرسال غير موجود.",
  },
  "accès introuvable.": {
    fr: "Accès introuvable.",
    ar: "الوصول غير موجود.",
  },
  "accès actif introuvable.": {
    fr: "Accès actif introuvable.",
    ar: "الوصول النشط غير موجود.",
  },
  "fichier justificatif incomplet.": {
    fr: "Fichier justificatif incomplet.",
    ar: "ملف المبرر غير مكتمل.",
  },
  "fichier invalide.": {
    fr: "Fichier invalide.",
    ar: "ملف غير صالح.",
  },
  "fichier introuvable.": {
    fr: "Fichier introuvable.",
    ar: "الملف غير موجود.",
  },
  "impossible d'envoyer l'e-mail d'accès. vérifiez la configuration smtp et réessayez.": {
    fr: "Impossible d'envoyer l'e-mail d'accès. Vérifiez la configuration SMTP et réessayez.",
    ar: "تعذر إرسال بريد الوصول. تحققوا من إعداد SMTP وأعيدوا المحاولة.",
  },
  "accès mis à jour mais l'e-mail n'a pas pu être envoyé. vérifiez smtp.": {
    fr: "Accès mis à jour mais l'e-mail n'a pas pu être envoyé. Vérifiez SMTP.",
    ar: "تم تحديث الوصول لكن تعذر إرسال البريد. تحققوا من SMTP.",
  },
  "impossible d'envoyer le message. réessayez plus tard.": {
    fr: "Impossible d'envoyer le message. Réessayez plus tard.",
    ar: "تعذر إرسال الرسالة. أعد المحاولة لاحقاً.",
  },
  "accès entreprise indisponible.": {
    fr: "Accès entreprise indisponible.",
    ar: "وصول الشركة غير متاح.",
  },
  "empty_file": {
    fr: "Fichier vide.",
    ar: "الملف فارغ.",
  },
  "file_too_large": {
    fr: "Fichier trop volumineux (10 Mo max).",
    ar: "الملف كبير جداً (10 ميغابايت كحد أقصى).",
  },
};

function normalizeMessage(value: string) {
  return value.trim().toLowerCase();
}

export function translatePortalApiError(error: unknown, locale: PortalLocale): string {
  const fr = locale === "fr";

  if (!(error instanceof ApiError)) {
    if (error instanceof Error && error.message.trim()) {
      const byMsg = BY_MESSAGE[normalizeMessage(error.message)];
      if (byMsg) return fr ? byMsg.fr : byMsg.ar;
      return fr ? error.message : GENERIC.ar;
    }
    return fr ? GENERIC.fr : GENERIC.ar;
  }

  const byMsg = BY_MESSAGE[normalizeMessage(error.message)];
  if (byMsg) return fr ? byMsg.fr : byMsg.ar;

  const byCode = BY_CODE[error.code];
  if (byCode) return fr ? byCode.fr : byCode.ar;

  if (error.message.trim()) return fr ? error.message : GENERIC.ar;
  return fr ? GENERIC.fr : GENERIC.ar;
}
