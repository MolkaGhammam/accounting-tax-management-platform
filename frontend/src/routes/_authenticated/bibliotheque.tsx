import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  Banknote,
  BookOpen,
  BriefcaseBusiness,
  ChevronDown,
  Factory,
  Files,
  FileText,
  FolderKanban,
  FolderSync,
  Globe2,
  Handshake,
  Heart,
  Landmark,
  Layers3,
  Lock,
  Network,
  RefreshCw,
  Scale,
  Search,
  Sprout,
  Tractor,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { SectorCard, type AgreementCardData } from "@/components/SectorCard";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import type { Locale } from "@/i18n/dict";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { normalizeArabic } from "@/lib/arabic-normalize";
import { getSector } from "@/lib/sectors";

export const Route = createFileRoute("/_authenticated/bibliotheque")({
  component: BibliothequePage,
});

type LibraryStep =
  | "root"
  | "legal-codes"
  | "social"
  | "labor"
  | "security"
  | "labor-code"
  | "labor-orders"
  | "security-non-agri"
  | "security-agri-other"
  | "security-work-accidents"
  | "agreements"
  | "international"
  | "arab"
  | "framework"
  | "sectorial"
  | "minimum-wage"
  | "framework-agri"
  | "framework-non-agri"
  | "sectorial-updated"
  | "sectorial-originals";

type LibraryNode = {
  id: LibraryStep;
  title: Record<Locale, string>;
  description: Record<Locale, string>;
  icon: typeof FileText;
  count?: Record<Locale, string>;
  disabled?: boolean;
};

type LibraryDocumentCard = AgreementCardData & {
  doc_type: string;
  locale?: Locale;
  library_path?: string | null;
};

const FAVORITE_LIMIT = 5;

function favoriteStorageKey(locale: Locale) {
  return `lango_favorite_conventions_${locale}`;
}

function readFavoriteSlugs(locale: Locale) {
  if (typeof window === "undefined") return [] as string[];
  try {
    const value = JSON.parse(window.localStorage.getItem(favoriteStorageKey(locale)) || "[]");
    return Array.isArray(value)
      ? value.filter((slug): slug is string => typeof slug === "string")
      : [];
  } catch {
    return [];
  }
}

function writeFavoriteSlugs(locale: Locale, slugs: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    favoriteStorageKey(locale),
    JSON.stringify(slugs.slice(0, FAVORITE_LIMIT)),
  );
}

const libraryTree: Record<LibraryStep, LibraryNode[]> = {
  root: [
    {
      id: "legal-codes",
      title: { ar: "المجلات القانونية", fr: "Codes juridiques" },
      description: {
        ar: "مجموعة المجلات والنصوص القانونية التونسية المنظمة حسب كل مجلة، مع قراءة محمية وبحث داخل النص.",
        fr: "Collection des codes juridiques tunisiens, organisée par code, avec lecture protégée et recherche dans le texte.",
      },
      icon: BookOpen,
      count: { ar: "15 مجلة", fr: "15 codes" },
    },
    {
      id: "social",
      title: { ar: "القانون الاجتماعي", fr: "Droit social" },
      description: {
        ar: "أول مجال نشط داخل المنصة: قانون الشغل، الضمان الاجتماعي، الاتفاقيات، والأوامر التطبيقية ذات الصلة.",
        fr: "Premier domaine actif : droit du travail, sécurité sociale, conventions et textes d'application associés.",
      },
      icon: Scale,
      count: { ar: "مدخل رئيسي", fr: "Entrée principale" },
    },
  ],
  social: [
    {
      id: "labor",
      title: { ar: "قانون الشغل", fr: "Droit du travail" },
      description: {
        ar: "مجلة الشغل، الأوامر المتممة، الاتفاقيات المشتركة، والاتفاقيات الدولية والعربية.",
        fr: "Code du travail, textes complémentaires, conventions collectives, conventions internationales et arabes.",
      },
      icon: BriefcaseBusiness,
      count: { ar: "نشط الآن", fr: "Actif" },
    },
    {
      id: "security",
      title: { ar: "قانون الضمان الاجتماعي", fr: "Sécurité sociale" },
      description: {
        ar: "مسار مخصص لاحقاً للنصوص المتعلقة بالتغطية الاجتماعية والأنظمة الاجتماعية.",
        fr: "Parcours prévu pour les textes relatifs à la couverture sociale et aux régimes sociaux.",
      },
      icon: Landmark,
      count: { ar: "قريباً", fr: "Bientôt" },
    },
  ],
  labor: [
    {
      id: "labor-code",
      title: {
        ar: "مجلة الشغل والأوامر المتممة لها",
        fr: "Code du travail et textes complémentaires",
      },
      description: {
        ar: "مجلة الشغل مع الأوامر والنصوص التطبيقية المكملة لها، منظمة للقراءة والبحث داخل المنصة.",
        fr: "Le Code du travail avec ses textes et décrets complémentaires, structurés pour la lecture et la recherche.",
      },
      icon: BookOpen,
    },
    {
      id: "agreements",
      title: { ar: "الاتفاقيات المشتركة", fr: "Conventions collectives" },
      description: {
        ar: "الاتفاقيات الإطارية والقطاعية مع النصوص الأصلية والملاحق التعديلية.",
        fr: "Conventions cadres et sectorielles avec textes originaux et avenants.",
      },
      icon: Network,
    },
    {
      id: "international",
      title: { ar: "الاتفاقيات الدولية", fr: "Conventions internationales" },
      description: {
        ar: "الاتفاقيات الدولية ذات العلاقة بالشغل والمعايير المهنية.",
        fr: "Conventions internationales liées au travail et aux normes professionnelles.",
      },
      icon: Globe2,
      count: { ar: "4 عربية / 37 فرنسية", fr: "4 ar / 37 fr" },
    },
    {
      id: "arab",
      title: { ar: "الاتفاقيات العربية", fr: "Conventions arabes" },
      description: {
        ar: "الاتفاقيات العربية ذات العلاقة بعلاقات الشغل والحماية الاجتماعية.",
        fr: "Conventions arabes liées aux relations de travail et à la protection sociale.",
      },
      icon: Globe2,
      count: { ar: "قريباً", fr: "Bientôt" },
      disabled: true,
    },
  ],
  agreements: [
    {
      id: "framework",
      title: { ar: "الاتفاقيات المشتركة الإطارية", fr: "Conventions collectives cadres" },
      description: {
        ar: "تنقسم إلى قطاع فلاحي وقطاع غير فلاحي.",
        fr: "Réparties entre secteur agricole et secteur non agricole.",
      },
      icon: Layers3,
      count: { ar: "قسمان", fr: "2 sections" },
    },
    {
      id: "minimum-wage",
      title: { ar: "الأجر الأدنى SMIG / SMAG", fr: "Salaire minimum SMIG / SMAG" },
      description: {
        ar: "مسار مخصص للأجر الأدنى المضمون في القطاع غير الفلاحي والفلاحي.",
        fr: "Parcours dédié au salaire minimum garanti non agricole et agricole.",
      },
      icon: Banknote,
      count: { ar: "SMIG / SMAG", fr: "SMIG / SMAG" },
    },
    {
      id: "sectorial",
      title: { ar: "الاتفاقيات المشتركة القطاعية", fr: "Conventions collectives sectorielles" },
      description: {
        ar: "تضم 54 اتفاقية قطاعية مع النص الأصلي والتنقيحات والملاحق.",
        fr: "Regroupe 54 conventions sectorielles avec textes originaux, révisions et avenants.",
      },
      icon: Factory,
      count: { ar: "54 اتفاقية", fr: "54 conventions" },
    },
  ],
  framework: [
    {
      id: "framework-agri",
      title: { ar: "القطاع الفلاحي", fr: "Secteur agricole" },
      description: {
        ar: "الاتفاقية الإطارية الخاصة بالقطاع الفلاحي.",
        fr: "Convention cadre propre au secteur agricole.",
      },
      icon: Sprout,
      count: { ar: "إطارية", fr: "Cadre" },
    },
    {
      id: "framework-non-agri",
      title: { ar: "القطاع غير الفلاحي", fr: "Secteur non agricole" },
      description: {
        ar: "الاتفاقية الإطارية الخاصة بالقطاع غير الفلاحي.",
        fr: "Convention cadre propre au secteur non agricole.",
      },
      icon: BriefcaseBusiness,
      count: { ar: "إطارية", fr: "Cadre" },
    },
  ],
  sectorial: [
    {
      id: "sectorial-updated",
      title: { ar: "الاتفاقيات القطاعية المحينة", fr: "Conventions sectorielles consolidées" },
      description: {
        ar: "النسخة المحينة لكل اتفاقية قطاعية بعد إدماج التنقيحات المتوفرة.",
        fr: "Version consolidée de chaque convention après intégration des révisions disponibles.",
      },
      icon: RefreshCw,
      count: { ar: "54 محينة", fr: "54 consolidées" },
    },
    {
      id: "sectorial-originals",
      title: { ar: "النص الأصلي والملاحق التعديلية", fr: "Texte original et avenants" },
      description: {
        ar: "النص الأصلي لكل اتفاقية مع الملاحق التعديلية. تقديرياً: 864 نصاً، بمعدل أصل وقرابة 15 تنقيحاً لكل اتفاقية.",
        fr: "Texte original de chaque convention avec ses avenants. Référence estimée : environ 864 textes.",
      },
      icon: Archive,
      count: { ar: "864 نصاً", fr: "864 textes" },
    },
  ],
  security: [
    {
      id: "security-non-agri",
      title: { ar: "أجراء القطاع غير الفلاحي", fr: "Salariés du secteur non agricole" },
      description: {
        ar: "نظام الضمان الاجتماعي الخاص بالأجراء في القطاع غير الفلاحي.",
        fr: "Régime de sécurité sociale applicable aux salariés du secteur non agricole.",
      },
      icon: BriefcaseBusiness,
      count: { ar: "1 نص", fr: "Bientôt" },
    },
    {
      id: "security-agri-other",
      title: { ar: "القطاع الفلاحي وأنظمة أخرى", fr: "Secteur agricole et autres régimes" },
      description: {
        ar: "أنظمة التغطية الاجتماعية الخاصة بالقطاع الفلاحي وبعض الأنظمة الاجتماعية الأخرى.",
        fr: "Régimes de couverture sociale du secteur agricole et autres régimes particuliers.",
      },
      icon: Tractor,
      count: { ar: "1 نص", fr: "Bientôt" },
    },
    {
      id: "security-work-accidents",
      title: { ar: "حوادث الشغل", fr: "Accidents du travail" },
      description: {
        ar: "المسار الخاص بحوادث الشغل والأمراض المهنية والتعويضات المرتبطة بها.",
        fr: "Parcours consacré aux accidents du travail, maladies professionnelles et indemnisations.",
      },
      icon: Heart,
      count: { ar: "1 نص", fr: "Bientôt" },
    },
  ],
  "labor-code": [],
  "labor-orders": [],
  "security-non-agri": [],
  "security-agri-other": [],
  "security-work-accidents": [],
  international: [],
  arab: [],
  "framework-agri": [],
  "framework-non-agri": [],
  "minimum-wage": [],
  "sectorial-updated": [],
  "sectorial-originals": [],
  "legal-codes": [],
};

const stepTitle: Record<LibraryStep, Record<Locale, string>> = {
  root: { ar: "مكتبة القانون التونسي", fr: "Bibliothèque du droit tunisien" },
  "legal-codes": { ar: "المجلات القانونية", fr: "Codes juridiques" },
  social: { ar: "القانون الاجتماعي", fr: "Droit social" },
  labor: { ar: "قانون الشغل", fr: "Droit du travail" },
  security: { ar: "قانون الضمان الاجتماعي", fr: "Sécurité sociale" },
  "labor-code": {
    ar: "مجلة الشغل والأوامر المتممة لها",
    fr: "Code du travail et textes complémentaires",
  },
  "labor-orders": {
    ar: "الأوامر المتممة لمجلة الشغل",
    fr: "Textes complémentaires du Code du travail",
  },
  "security-non-agri": { ar: "أجراء القطاع غير الفلاحي", fr: "Salariés du secteur non agricole" },
  "security-agri-other": {
    ar: "القطاع الفلاحي وأنظمة أخرى",
    fr: "Secteur agricole et autres régimes",
  },
  "security-work-accidents": { ar: "حوادث الشغل", fr: "Accidents du travail" },
  agreements: { ar: "الاتفاقيات المشتركة", fr: "Conventions collectives" },
  international: { ar: "الاتفاقيات الدولية", fr: "Conventions internationales" },
  arab: { ar: "الاتفاقيات العربية", fr: "Conventions arabes" },
  framework: { ar: "الاتفاقيات المشتركة الإطارية", fr: "Conventions collectives cadres" },
  sectorial: { ar: "الاتفاقيات المشتركة القطاعية", fr: "Conventions collectives sectorielles" },
  "minimum-wage": { ar: "الأجر الأدنى SMIG / SMAG", fr: "Salaire minimum SMIG / SMAG" },
  "framework-agri": { ar: "القطاع الفلاحي", fr: "Secteur agricole" },
  "framework-non-agri": { ar: "القطاع غير الفلاحي", fr: "Secteur non agricole" },
  "sectorial-updated": {
    ar: "الاتفاقيات القطاعية المحينة",
    fr: "Conventions sectorielles consolidées",
  },
  "sectorial-originals": { ar: "النص الأصلي والملاحق التعديلية", fr: "Texte original et avenants" },
};

const libraryCopy = {
  ar: {
    badge: "مكتبة القانون التونسي",
    title: "ولوج ذكي وواضح إلى القوانين التونسية",
    intro:
      "تم تنظيم المكتبة كمسار هرمي قابل للتوسع: تبدأ حاليا من القانون الاجتماعي، ثم تختار قانون الشغل أو الضمان الاجتماعي، وبعدها تصل إلى مجلة الشغل أو الاتفاقيات حسب النوع والتصنيف. ستضاف بقية فروع القانون التونسي بنفس الهيكلة.",
    currentPath: "المسار الحالي",
    pathSeparator: " ← ",
    shortcutEyebrow: "اختصار ذكي للاتفاقيات المشتركة",
    shortcutTitle: "اختر الاتفاقية القطاعية من القائمة للوصول المباشر",
    shortcutText:
      "هذه القائمة تعمل كرابط سريع إلى الاتفاقيات المشتركة القطاعية. عند استكمال قاعدة البيانات ستضم الاتفاقيات الـ54 كاملة في نفس المكان.",
    shortcutLabel: "اختيار اتفاقية قطاعية",
    loadingAgreements: "جاري تحميل الاتفاقيات...",
    chooseAgreement: (n: number) => `اختر اتفاقية من القائمة (${n}/54)`,
    noAgreements: "لا توجد اتفاقيات منشورة بعد",
    shortcutDirect: "اختصار مباشر",
    favoritesEyebrow: "المفضلة",
    favoritesTitle: "اتفاقياتك المفضلة",
    favoritesText: "اختر حتى 5 اتفاقيات باستعمال رمز القلب في البطاقات لتظهر هنا كاختصارات ثابتة.",
    favoritesEmpty: "لم تختر أي اتفاقية مفضلة بعد.",
    favoritesLimit: (n: number) => `${n}/5`,
    removeFavorite: "إزالة من المفضلة",
    loadingLibrary: "جاري تحميل محتوى المكتبة...",
    later: "لاحقاً",
    selectedPath: "المسار المحدد",
    defaultTerminal: "سيتم عرض المحتوى القانوني المرتبط بهذا المسار هنا.",
    emptyTitle: "لا توجد وثائق في هذا المسار بعد",
    emptyBody: (title: string) =>
      `${title} جاهز في هيكلة المكتبة. عند إضافة الوثائق من الإدارة ستظهر هنا بنفس هذا المسار.`,
    explorerEyebrow: "تصفح الاتفاقيات القطاعية",
    explorerTitle: "قائمة عملية للوصول إلى 54 اتفاقية",
    explorerText:
      "استعمل البحث أو تصفية القطاع لتقليل القائمة بسرعة، ثم افتح الاتفاقية مباشرة من البطاقة.",
    loaded: "المتوفرة",
    visible: "المعروضة",
    sectors: "القطاعات",
    searchPlaceholder: "ابحث باسم الاتفاقية أو القطاع...",
    allSectors: "كل القطاعات",
    all: "الكل",
    noMatchTitle: "لا توجد نتيجة مطابقة",
    noMatchText: "جرّب كلمة أخرى من اسم الاتفاقية أو ألغ تصفية القطاع.",
    terminalDescriptions: {
      "labor-code":
        "هنا تظهر مجلة الشغل مع الأوامر والنصوص التطبيقية المكملة لها، مع قراءة محمية وبحث داخل النص.",
      "legal-codes":
        "هنا تظهر المجلات القانونية التونسية المنظمة حسب كل مجلة. اختر المجلة لفتح النص المحمي والبحث داخله.",
      "framework-agri": "هذا المسار مخصص للاتفاقية المشتركة الإطارية للقطاع الفلاحي عند إضافتها.",
      "framework-non-agri":
        "هذا المسار مخصص للاتفاقية المشتركة الإطارية للقطاع غير الفلاحي عند إضافتها.",
      "sectorial-updated":
        "هنا تظهر الاتفاقيات القطاعية المحينة. الهدف هو الوصول إلى 54 اتفاقية قطاعية منظمة حسب القطاع.",
      "sectorial-originals":
        "هذا المسار سيجمع النص الأصلي والملاحق التعديلية لكل اتفاقية قطاعية. العدد المرجعي المطلوب: 864 نصاً تقريباً.",
      "labor-orders": "هذا المسار مخصص للأوامر المتممة لمجلة الشغل.",
      international:
        "هنا تظهر الاتفاقيات الدولية ضمن مسار قانون الشغل، منظمة حسب كل اتفاقية مع قراءة محمية وبحث داخل النص.",
      arab: "هذا المسار مخصص للاتفاقيات العربية ذات العلاقة بالشغل.",
      security:
        "اختر أحد المسارات الثلاثة لقانون الضمان الاجتماعي: أجراء القطاع غير الفلاحي، القطاع الفلاحي والأنظمة الأخرى، أو حوادث الشغل.",
      "security-non-agri":
        "هذا المسار مخصص لنظام الضمان الاجتماعي الخاص بأجراء القطاع غير الفلاحي.",
      "security-agri-other": "هذا المسار مخصص لأنظمة القطاع الفلاحي والأنظمة الاجتماعية الأخرى.",
      "security-work-accidents":
        "هذا المسار مخصص لحوادث الشغل والأمراض المهنية والتعويضات المرتبطة بها.",
    } as Partial<Record<LibraryStep, string>>,
  },
  fr: {
    badge: "Bibliothèque du droit tunisien",
    title: "Un accès clair et intelligent aux lois tunisiennes",
    intro:
      "La bibliothèque est organisée comme un parcours hiérarchique extensible : droit social, puis droit du travail ou sécurité sociale, puis Code du travail ou conventions selon le type et la classification. Les autres branches du droit tunisien suivront la même structure.",
    currentPath: "Parcours actuel",
    pathSeparator: " → ",
    shortcutEyebrow: "Raccourci intelligent vers les conventions collectives",
    shortcutTitle: "Choisissez une convention sectorielle dans la liste",
    shortcutText:
      "Cette liste sert d'accès rapide aux conventions collectives sectorielles. Une fois la base complétée, les 54 conventions seront accessibles ici.",
    shortcutLabel: "Choisir une convention sectorielle",
    loadingAgreements: "Chargement des conventions...",
    chooseAgreement: (n: number) => `Choisir une convention (${n}/54)`,
    noAgreements: "Aucune convention publiée pour le moment",
    shortcutDirect: "Accès direct",
    favoritesEyebrow: "Favoris",
    favoritesTitle: "Vos conventions favorites",
    favoritesText:
      "Sélectionnez jusqu'à 5 conventions avec le coeur sur les cartes pour les retrouver ici.",
    favoritesEmpty: "Aucune convention favorite pour le moment.",
    favoritesLimit: (n: number) => `${n}/5`,
    removeFavorite: "Retirer des favoris",
    loadingLibrary: "Chargement du contenu de la bibliothèque...",
    later: "Bientôt",
    selectedPath: "Parcours sélectionné",
    defaultTerminal: "Le contenu juridique lié à ce parcours sera affiché ici.",
    emptyTitle: "Aucun document dans ce parcours",
    emptyBody: (title: string) =>
      `${title} est prêt dans la structure de la bibliothèque. Les documents ajoutés depuis l'administration apparaîtront ici.`,
    explorerEyebrow: "Explorer les conventions sectorielles",
    explorerTitle: "Une liste pratique pour accéder aux 54 conventions",
    explorerText:
      "Utilisez la recherche ou le filtre par secteur pour réduire la liste, puis ouvrez la convention depuis sa carte.",
    loaded: "Chargées",
    visible: "Affichées",
    sectors: "Secteurs",
    searchPlaceholder: "Rechercher par convention ou secteur...",
    allSectors: "Tous les secteurs",
    all: "Tous",
    noMatchTitle: "Aucun résultat correspondant",
    noMatchText: "Essayez un autre mot-clé ou retirez le filtre secteur.",
    terminalDescriptions: {
      "labor-code":
        "Le Code du travail et ses textes complémentaires disponibles dans la base apparaissent ici, avec lecture protégée et recherche dans le texte.",
      "legal-codes":
        "Les codes juridiques tunisiens apparaissent ici, organisés par code avec lecture protégée et recherche dans le texte.",
      "framework-agri":
        "Ce parcours est réservé à la convention collective cadre du secteur agricole lorsqu'elle sera ajoutée.",
      "framework-non-agri":
        "Ce parcours est réservé à la convention collective cadre du secteur non agricole lorsqu'elle sera ajoutée.",
      "sectorial-updated":
        "Les conventions sectorielles consolidées apparaissent ici. L'objectif est d'atteindre 54 conventions organisées par secteur.",
      "sectorial-originals":
        "Ce parcours réunira le texte original et les avenants de chaque convention sectorielle. Référence visée : environ 864 textes.",
      "labor-orders": "Ce parcours est réservé aux textes complémentaires du Code du travail.",
      international:
        "Les conventions internationales apparaissent ici dans le parcours Droit du travail, organisées par convention avec lecture protégée et recherche dans le texte.",
      arab: "Ce parcours est réservé aux conventions arabes liées au travail.",
      security:
        "Choisissez l'un des trois parcours de sécurité sociale : salariés non agricoles, secteur agricole et autres régimes, ou accidents du travail.",
      "security-non-agri":
        "Ce parcours est réservé au régime de sécurité sociale des salariés du secteur non agricole.",
      "security-agri-other":
        "Ce parcours est réservé au secteur agricole et aux autres régimes sociaux particuliers.",
      "security-work-accidents":
        "Ce parcours est réservé aux accidents du travail, maladies professionnelles et indemnisations associées.",
    } as Partial<Record<LibraryStep, string>>,
  },
};

function BibliothequePage() {
  const { locale } = useI18n();
  const copy = libraryCopy[locale];
  const navigate = useNavigate();
  const [selectedStep, setSelectedStep] = useState<LibraryStep>("root");
  const [selectedAgreement, setSelectedAgreement] = useState("");
  const [agreementPickerOpen, setAgreementPickerOpen] = useState(false);
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ["library_docs", locale],
    queryFn: async () =>
      (await api.legalDocuments(false, locale)).map((doc): LibraryDocumentCard => ({
        id: doc.id,
        slug: doc.slug,
        title: doc.title,
        description: doc.description,
        sector: doc.sector,
        status: doc.status ?? "active",
        access_tier: doc.access_tier ?? "subscription",
        published_at: doc.published_at,
        revised_at: doc.revised_at,
        article_count: doc.article_count ?? 0,
        section_count: doc.section_count ?? 0,
        doc_type: doc.doc_type,
        locale: doc.locale,
        library_path: doc.library_path,
      })),
  });

  const codes = useMemo(
    () =>
      (data ?? [])
        .filter((doc) => doc.doc_type === "code")
        .filter((doc) => (doc.locale ?? "ar") === locale)
        .filter((doc) => doc.library_path === "social/labor/code")
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [data, locale],
  );
  const legalCodes = useMemo(
    () =>
      (data ?? [])
        .filter((doc) => doc.doc_type === "code")
        .filter((doc) => (doc.locale ?? "ar") === locale)
        .filter((doc) => doc.library_path === "legal-codes")
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [data, locale],
  );
  const internationalConventions = useMemo(
    () =>
      (data ?? [])
        .filter((doc) => doc.doc_type === "convention")
        .filter((doc) => (doc.locale ?? "ar") === locale)
        .filter((doc) => doc.library_path === "social/labor/international-conventions")
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [data, locale],
  );
  const frameworkAgreements = useMemo(
    () =>
      (data ?? [])
        .filter((doc) => doc.doc_type === "convention")
        .filter((doc) => (doc.locale ?? "ar") === locale)
        .filter((doc) => doc.library_path?.startsWith("social/labor/agreements/framework/"))
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [data, locale],
  );
  const minimumWageDocs = useMemo(
    () =>
      (data ?? [])
        .filter((doc) => (doc.locale ?? "ar") === locale)
        .filter((doc) => doc.library_path === "social/labor/agreements/minimum-wage")
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [data, locale],
  );
  const agreements = useMemo(
    () =>
      (data ?? [])
        .filter((doc) => doc.doc_type === "convention")
        .filter((doc) => (doc.locale ?? "ar") === locale)
        .filter((doc) => doc.library_path === "social/labor/agreements/sectorial/updated")
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [data, locale],
  );
  const socialSecurityDocs = useMemo(
    () =>
      (data ?? [])
        .filter((doc) => doc.doc_type === "code")
        .filter((doc) => (doc.locale ?? "ar") === locale)
        .filter((doc) => doc.library_path?.startsWith("social/security/"))
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [data, locale],
  );

  useEffect(() => {
    setFavoriteSlugs(readFavoriteSlugs(locale));
  }, [locale]);

  const favoriteDocs = useMemo(
    () =>
      favoriteSlugs
        .map((slug) => agreements.find((doc) => doc.slug === slug))
        .filter((doc): doc is LibraryDocumentCard => Boolean(doc)),
    [agreements, favoriteSlugs],
  );

  const selectedPath = getPathToStep(selectedStep);
  const focusedRoot = selectedStep === "root" ? null : (selectedPath[1] ?? selectedStep);
  const selectedHasChildren = hasLibraryChildren(selectedStep);
  const terminalDocs = getTerminalDocs(
    selectedStep,
    codes,
    agreements,
    legalCodes,
    internationalConventions,
    frameworkAgreements,
    minimumWageDocs,
    socialSecurityDocs,
  );

  function toggleFavorite(doc: AgreementCardData) {
    setFavoriteSlugs((current) => {
      const exists = current.includes(doc.slug);
      const next = exists
        ? current.filter((slug) => slug !== doc.slug)
        : current.length >= FAVORITE_LIMIT
          ? current
          : [...current, doc.slug];
      writeFavoriteSlugs(locale, next);
      return next;
    });
  }

  function selectNode(next: LibraryStep) {
    setSelectedStep(next);
  }

  return (
    <div className="space-y-6">
      <section className="modern-card overflow-hidden rounded-[30px] p-6 sm:p-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
          <div>
            <span className="rounded-full bg-teal/10 px-3 py-1 text-xs font-semibold text-teal">
              {copy.badge}
            </span>
            <h1 className="fluid-title mt-3 font-display font-bold text-ink">{copy.title}</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-ink-soft">{copy.intro}</p>
          </div>
          <div className="rounded-[24px] border border-line bg-petrol p-5 text-white shadow-2xl shadow-petrol/20">
            <Network className="h-7 w-7 text-teal" />
            <p className="mt-4 text-sm text-white/75">{copy.currentPath}</p>
            <p className="mt-1 font-display text-2xl font-bold">
              {stepTitle[selectedStep][locale]}
            </p>
            <p className="mt-3 line-clamp-3 text-sm leading-6 text-white/75">
              {selectedPath.map((item) => stepTitle[item][locale]).join(copy.pathSeparator)}
            </p>
          </div>
        </div>
      </section>

      <section className="modern-card rounded-[26px] p-5 sm:p-6">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,380px)] lg:items-center">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-teal">{copy.shortcutEyebrow}</p>
            <h2 className="mt-1 font-display text-lg font-bold leading-snug text-ink sm:text-xl">
              {copy.shortcutTitle}
            </h2>
            <p className="mt-2 text-sm leading-7 text-ink-soft">{copy.shortcutText}</p>
          </div>
          <div className="min-w-0 rounded-[18px] border border-line bg-surface-2 p-3">
            <button
              type="button"
              id="agreement-shortcut"
              disabled={isLoading || agreements.length === 0}
              onClick={() => setAgreementPickerOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={agreementPickerOpen}
              aria-label={copy.shortcutLabel}
              className={cn(
                "flex w-full items-center gap-3 rounded-[14px] border border-line bg-surface px-3 py-3 text-start text-sm font-medium text-ink outline-none transition",
                "hover:border-teal/40 focus-visible:border-teal focus-visible:ring-2 focus-visible:ring-teal/15",
                "disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-soft",
              )}
            >
              <span className="min-w-0 flex-1 break-words leading-6">
                {isLoading
                  ? copy.loadingAgreements
                  : selectedAgreement
                    ? (agreements.find((doc) => doc.slug === selectedAgreement)?.title ??
                      copy.chooseAgreement(agreements.length))
                    : agreements.length > 0
                      ? copy.chooseAgreement(agreements.length)
                      : copy.noAgreements}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
            </button>
            <div className="mt-2 flex items-center justify-between gap-3 px-1 text-[11px] text-ink-soft">
              <span>{copy.shortcutDirect}</span>
              <span dir="ltr">{agreements.length}/54</span>
            </div>
          </div>
        </div>

        <Dialog open={agreementPickerOpen} onOpenChange={setAgreementPickerOpen}>
          <DialogContent className="flex max-h-[min(90dvh,640px)] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-[22px] border-line p-0 sm:w-full">
            <DialogHeader className="shrink-0 border-b border-line px-4 py-4 pe-12 text-start sm:px-5">
              <DialogTitle className="font-display text-base font-bold text-ink sm:text-lg">
                {copy.shortcutLabel}
              </DialogTitle>
            </DialogHeader>
            <Command className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-none bg-transparent">
              <CommandInput
                placeholder={copy.searchPlaceholder}
                className="h-11 text-sm"
              />
              <CommandList className="max-h-[min(55dvh,420px)] flex-1 overflow-y-auto overscroll-contain px-1 pb-2">
                <CommandEmpty className="py-8 text-sm text-ink-soft">{copy.noMatchTitle}</CommandEmpty>
                <CommandGroup className="p-1">
                  {agreements.map((doc) => (
                    <CommandItem
                      key={doc.id}
                      value={`${doc.title} ${doc.slug}`}
                      onSelect={() => {
                        setSelectedAgreement(doc.slug);
                        setAgreementPickerOpen(false);
                        navigate({
                          to: "/document/$slug",
                          params: { slug: doc.slug },
                        });
                      }}
                      className={cn(
                        "cursor-pointer items-start gap-2 rounded-[12px] px-3 py-3 text-sm leading-6 whitespace-normal break-words",
                        "data-[selected=true]:bg-teal/10 data-[selected=true]:text-ink",
                        selectedAgreement === doc.slug && "bg-teal/5",
                      )}
                    >
                      {doc.title}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </DialogContent>
        </Dialog>
      </section>

      <FavoriteConventions docs={favoriteDocs} locale={locale} onRemove={toggleFavorite} />

      <LibraryTreeMap
        locale={locale}
        selectedStep={selectedStep}
        focusedRoot={focusedRoot}
        onSelect={selectNode}
      />

      {!selectedHasChildren && selectedStep !== "root" ? (
        <section className="space-y-5">
          <TerminalIntro step={selectedStep} locale={locale} />
          {isLoading ? (
            <p className="modern-card rounded-[24px] p-6 text-sm text-ink-soft">
              {copy.loadingLibrary}
            </p>
          ) : terminalDocs.length > 0 ? (
            selectedStep === "sectorial-updated" || selectedStep === "sectorial-originals" ? (
              <AgreementExplorer
                docs={terminalDocs}
                locale={locale}
                favoriteSlugs={favoriteSlugs}
                onToggleFavorite={toggleFavorite}
              />
            ) : (
              <div className="responsive-grid">
                {terminalDocs.map((doc) => (
                  <SectorCard
                    key={doc.id}
                    doc={doc}
                    isFavorite={favoriteSlugs.includes(doc.slug)}
                    favoriteDisabled={favoriteSlugs.length >= FAVORITE_LIMIT}
                    onToggleFavorite={toggleFavorite}
                  />
                ))}
              </div>
            )
          ) : (
            <EmptyTerminal step={selectedStep} locale={locale} />
          )}
        </section>
      ) : null}
    </div>
  );
}

function hasLibraryChildren(step: LibraryStep) {
  return (libraryTree[step] ?? []).length > 0;
}

function getPathToStep(target: LibraryStep) {
  const path: LibraryStep[] = ["root"];
  if (target === "root") return path;

  function visit(parent: LibraryStep, currentPath: LibraryStep[]): LibraryStep[] | null {
    for (const child of libraryTree[parent] ?? []) {
      const nextPath = [...currentPath, child.id];
      if (child.id === target) return nextPath;
      const found = visit(child.id, nextPath);
      if (found) return found;
    }
    return null;
  }

  return visit("root", path) ?? path;
}

function getLibraryNode(step: LibraryStep) {
  for (const nodes of Object.values(libraryTree)) {
    const found = nodes.find((node) => node.id === step);
    if (found) return found;
  }
  return null;
}

function collectDescendantLevels(root: LibraryStep) {
  const levels: LibraryNode[][] = [];
  let current = libraryTree[root] ?? [];

  while (current.length) {
    levels.push(current);
    current = current.flatMap((node) => libraryTree[node.id] ?? []);
  }

  return levels;
}

function getTerminalDocs(
  step: LibraryStep,
  codes: LibraryDocumentCard[],
  agreements: LibraryDocumentCard[],
  legalCodes: LibraryDocumentCard[],
  internationalConventions: LibraryDocumentCard[],
  frameworkAgreements: LibraryDocumentCard[],
  minimumWageDocs: LibraryDocumentCard[],
  socialSecurityDocs: LibraryDocumentCard[],
) {
  if (step === "legal-codes") return legalCodes;
  if (step === "international") return internationalConventions;
  if (step === "security-non-agri") {
    return socialSecurityDocs.filter(
      (doc) => doc.library_path === "social/security/non-agri-employees",
    );
  }
  if (step === "security-agri-other") {
    return socialSecurityDocs.filter(
      (doc) => doc.library_path === "social/security/agri-other-regimes",
    );
  }
  if (step === "security-work-accidents") {
    return socialSecurityDocs.filter(
      (doc) => doc.library_path === "social/security/work-accidents",
    );
  }
  if (step === "labor-code") return codes;
  if (step === "framework-agri") {
    return frameworkAgreements.filter(
      (doc) => doc.library_path === "social/labor/agreements/framework/agri",
    );
  }
  if (step === "framework-non-agri") {
    return frameworkAgreements.filter(
      (doc) => doc.library_path === "social/labor/agreements/framework/non-agri",
    );
  }
  if (step === "minimum-wage") return minimumWageDocs;
  if (step === "sectorial-updated" || step === "sectorial-originals") return agreements;
  return [];
}

function FavoriteConventions({
  docs,
  locale,
  onRemove,
}: {
  docs: LibraryDocumentCard[];
  locale: Locale;
  onRemove: (doc: AgreementCardData) => void;
}) {
  const copy = libraryCopy[locale];
  const slots = Array.from({ length: FAVORITE_LIMIT }, (_, index) => docs[index] ?? null);

  return (
    <section className="space-y-3">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-teal">{copy.favoritesEyebrow}</p>
          <h2 className="font-display text-xl font-bold text-ink">{copy.favoritesTitle}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-soft">{copy.favoritesText}</p>
        </div>
        <span className="w-fit rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink-soft">
          {copy.favoritesLimit(docs.length)}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {slots.map((doc, index) =>
          doc ? (
            <FavoriteConventionCard
              key={doc.id}
              doc={doc}
              locale={locale}
              removeLabel={copy.removeFavorite}
              onRemove={() => onRemove(doc)}
            />
          ) : (
            <div
              key={`empty-${index}`}
              className="flex min-h-[8.5rem] items-center justify-center rounded-[16px] border border-dashed border-line bg-surface-2/50 p-4 text-center text-xs leading-5 text-ink-soft"
            >
              {docs.length === 0 && index === 0 ? copy.favoritesEmpty : `${index + 1}/5`}
            </div>
          ),
        )}
      </div>
    </section>
  );
}

function FavoriteConventionCard({
  doc,
  locale,
  removeLabel,
  onRemove,
}: {
  doc: LibraryDocumentCard;
  locale: Locale;
  removeLabel: string;
  onRemove: () => void;
}) {
  const sector = getSector(doc.sector);
  const Icon = sector.icon;

  return (
    <div
      className="group flex min-h-[8.5rem] flex-col justify-between rounded-[16px] border border-line bg-surface p-3 shadow-sm transition hover:border-teal hover:shadow-md"
      style={{ ["--sector-color" as string]: `var(${sector.colorVar})` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className="inline-flex max-w-[calc(100%-2.5rem)] items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-medium text-white"
          style={{ background: `var(${sector.colorVar})` }}
        >
          <Icon className="h-3 w-3 shrink-0" />
          <span className="truncate">{locale === "ar" ? sector.ar : sector.fr}</span>
        </span>
        <button
          type="button"
          aria-label={removeLabel}
          title={removeLabel}
          onClick={onRemove}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border border-teal bg-teal/10 text-teal transition hover:bg-teal hover:text-white"
        >
          <Heart className="h-3.5 w-3.5" fill="currentColor" />
        </button>
      </div>

      <Link
        to="/document/$slug"
        params={{ slug: doc.slug }}
        className="mt-3 line-clamp-3 text-sm font-bold leading-6 text-ink transition hover:text-teal"
      >
        {doc.title}
      </Link>

      <div
        className="mt-3 flex items-center justify-between gap-2 text-[11px] text-ink-soft"
        dir="ltr"
      >
        <span>{doc.section_count} sections</span>
        <span>{doc.article_count} articles</span>
      </div>
    </div>
  );
}

function AgreementExplorer({
  docs,
  locale,
  favoriteSlugs,
  onToggleFavorite,
}: {
  docs: LibraryDocumentCard[];
  locale: Locale;
  favoriteSlugs: string[];
  onToggleFavorite: (doc: AgreementCardData) => void;
}) {
  const copy = libraryCopy[locale];
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("all");

  const sectorOptions = useMemo(() => {
    const unique = [...new Set(docs.map((doc) => doc.sector).filter(Boolean))] as string[];
    return unique
      .map((key) => ({ key, label: getSector(key)[locale] }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [docs, locale]);

  const filteredDocs = useMemo(() => {
    const normalizedQuery = normalizeArabic(query.trim());
    return docs.filter((doc) => {
      const docSector = getSector(doc.sector);
      const matchesSector = sector === "all" || doc.sector === sector;
      const haystack = normalizeArabic(
        `${doc.title} ${doc.description ?? ""} ${docSector.ar} ${docSector.fr}`,
      );
      return matchesSector && (!normalizedQuery || haystack.includes(normalizedQuery));
    });
  }, [docs, query, sector]);

  return (
    <div className="space-y-4">
      <div className="rounded-[24px] border border-line bg-surface p-4 shadow-sm">
        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div>
            <p className="text-xs font-semibold text-teal">{copy.explorerEyebrow}</p>
            <h3 className="mt-1 font-display text-xl font-bold text-ink">{copy.explorerTitle}</h3>
            <p className="mt-1 text-sm leading-6 text-ink-soft">{copy.explorerText}</p>
          </div>
          <div className="grid grid-cols-1 gap-2 text-center sm:grid-cols-3">
            <MetricPill label={copy.loaded} value={`${docs.length}/54`} />
            <MetricPill label={copy.visible} value={String(filteredDocs.length)} />
            <MetricPill label={copy.sectors} value={String(sectorOptions.length)} />
          </div>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <label className="relative block">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.searchPlaceholder}
              className="h-12 w-full rounded-[14px] border border-line bg-surface-2 ps-10 pe-3 text-sm text-ink outline-none transition focus:border-teal focus:bg-surface focus:ring-2 focus:ring-teal/15"
            />
          </label>
          <select
            value={sector}
            onChange={(event) => setSector(event.target.value)}
            className="h-12 rounded-[14px] border border-line bg-surface-2 px-3 text-sm font-medium text-ink outline-none transition focus:border-teal focus:bg-surface focus:ring-2 focus:ring-teal/15"
          >
            <option value="all">{copy.allSectors}</option>
            {sectorOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {sectorOptions.length > 0 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setSector("all")}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                sector === "all"
                  ? "border-petrol bg-petrol text-white"
                  : "border-line bg-surface text-ink-soft hover:border-teal hover:text-teal"
              }`}
            >
              {copy.all}
            </button>
            {sectorOptions.map((option) => (
              <button
                key={option.key}
                onClick={() => setSector(option.key)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  sector === option.key
                    ? "border-petrol bg-petrol text-white"
                    : "border-line bg-surface text-ink-soft hover:border-teal hover:text-teal"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {filteredDocs.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filteredDocs.map((doc) => (
            <SectorCard
              key={doc.id}
              doc={doc}
              isFavorite={favoriteSlugs.includes(doc.slug)}
              favoriteDisabled={favoriteSlugs.length >= FAVORITE_LIMIT}
              onToggleFavorite={onToggleFavorite}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-[22px] border border-dashed border-line bg-surface-2 p-8 text-center">
          <FileText className="mx-auto h-8 w-8 text-teal" />
          <h3 className="mt-3 font-display text-lg font-bold text-ink">{copy.noMatchTitle}</h3>
          <p className="mt-1 text-sm text-ink-soft">{copy.noMatchText}</p>
        </div>
      )}
    </div>
  );
}

function MetricPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] border border-line bg-surface-2 px-3 py-2">
      <p className="font-mono text-sm font-bold text-petrol" dir="ltr">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-ink-soft">{label}</p>
    </div>
  );
}

function LibraryTreeMap({
  locale,
  selectedStep,
  focusedRoot,
  onSelect,
}: {
  locale: Locale;
  selectedStep: LibraryStep;
  focusedRoot: LibraryStep | null;
  onSelect: (step: LibraryStep) => void;
}) {
  const rootNode = focusedRoot ? getLibraryNode(focusedRoot) : null;
  const branchLevels = focusedRoot ? collectDescendantLevels(focusedRoot) : [];
  const selectedPath = getPathToStep(selectedStep);
  const socialBranch = selectedPath.includes("labor")
    ? "labor"
    : selectedPath.includes("security")
      ? "security"
      : "social";
  const displayRootNode =
    focusedRoot === "social" && socialBranch !== "social" ? getLibraryNode(socialBranch) : rootNode;

  return (
    <section className="modern-card rounded-[26px] p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-2">
        {libraryTree.root.map((node) => (
          <LibraryNodeCard
            key={node.id}
            node={node}
            locale={locale}
            active={selectedStep === node.id || focusedRoot === node.id}
            hasChildren={hasLibraryChildren(node.id)}
            onClick={() => onSelect(node.id)}
          />
        ))}
      </div>

      {focusedRoot && rootNode ? (
        <div className="mt-5 border-t border-line pt-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-teal">{libraryCopy[locale].selectedPath}</p>
              <h2 className="mt-1 font-display text-xl font-bold text-ink">
                {displayRootNode?.title[locale] ?? rootNode.title[locale]}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSelect("root")}
              className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink-soft transition hover:border-teal hover:text-teal"
            >
              {stepTitle.root[locale]}
            </button>
          </div>

          {focusedRoot === "social" && socialBranch === "social" ? (
            <SocialBranchChooser locale={locale} selectedStep={selectedStep} onSelect={onSelect} />
          ) : focusedRoot === "social" && socialBranch === "labor" ? (
            <LaborLawTreeDiagram locale={locale} selectedStep={selectedStep} onSelect={onSelect} />
          ) : focusedRoot === "social" && socialBranch === "security" ? (
            <SecurityTreeDiagram locale={locale} selectedStep={selectedStep} onSelect={onSelect} />
          ) : (
            <div className="space-y-0">
              {branchLevels.map((level, index) => (
                <LibraryTreeLevel
                  key={`branch-level-${index}`}
                  level={level}
                  locale={locale}
                  selectedStep={selectedStep}
                  onSelect={onSelect}
                  depth={index + 1}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function SocialBranchChooser({
  locale,
  selectedStep,
  onSelect,
}: {
  locale: Locale;
  selectedStep: LibraryStep;
  onSelect: (step: LibraryStep) => void;
}) {
  const socialChildren = libraryTree.social;

  return (
    <section className="rounded-[24px] border border-line bg-[linear-gradient(180deg,#ffffff_0%,#f8fbfb_100%)] p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-2">
        {socialChildren.map((node) => (
          <LibraryNodeCard
            key={node.id}
            node={node}
            locale={locale}
            active={selectedStep === node.id}
            hasChildren={hasLibraryChildren(node.id)}
            onClick={() => onSelect(node.id)}
          />
        ))}
      </div>
    </section>
  );
}

function LaborLawTreeDiagram({
  locale,
  selectedStep,
  onSelect,
}: {
  locale: Locale;
  selectedStep: LibraryStep;
  onSelect: (step: LibraryStep) => void;
}) {
  const nodes = {
    labor: getLibraryNode("labor"),
    arab: getLibraryNode("arab"),
    international: getLibraryNode("international"),
    agreements: getLibraryNode("agreements"),
    code: getLibraryNode("labor-code"),
    sectorial: getLibraryNode("sectorial"),
    framework: getLibraryNode("framework"),
    minimumWage: getLibraryNode("minimum-wage"),
    originals: getLibraryNode("sectorial-originals"),
    updated: getLibraryNode("sectorial-updated"),
    nonAgri: getLibraryNode("framework-non-agri"),
    agri: getLibraryNode("framework-agri"),
  };

  if (!nodes.labor) return null;

  const mobileGroups = [
    { nodes: [nodes.labor] },
    { nodes: [nodes.code, nodes.agreements, nodes.international, nodes.arab] },
    { nodes: [nodes.sectorial, nodes.minimumWage, nodes.framework] },
    { nodes: [nodes.originals, nodes.updated] },
    { nodes: [nodes.nonAgri, nodes.agri] },
  ];

  return (
    <section className="relative overflow-hidden rounded-[28px] border border-line bg-[radial-gradient(circle_at_50%_0%,rgba(31,157,145,0.055),transparent_35%),linear-gradient(180deg,#ffffff_0%,#f7f9fa_100%)] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <SocialTreeHeader locale={locale} root={nodes.labor} branch="labor" />
      <LibraryTreeMobileNav
        groups={mobileGroups}
        locale={locale}
        selectedStep={selectedStep}
        onSelect={onSelect}
      />
      <div className="mt-7 hidden overflow-x-auto pb-4 xl:block">
        <div className="relative mx-auto w-full max-w-[1040px] min-w-0">
          <div className="flex justify-center">
            <TreeDiagramCard
              node={nodes.labor}
              locale={locale}
              active={selectedStep === "labor"}
              onClick={() => onSelect("labor")}
              variant="root"
            />
          </div>

          <TreeConnector className="mx-auto mt-4 w-full max-w-[900px]" slots={4} />
          <TreeLevel className="mx-auto grid w-full max-w-[960px] grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-[18px]">
            {[nodes.code, nodes.agreements, nodes.international, nodes.arab]
              .filter((node): node is LibraryNode => Boolean(node))
              .map((node) => (
                <TreeDiagramCard
                  key={node.id}
                  node={node}
                  locale={locale}
                  active={selectedStep === node.id}
                  onClick={() => onSelect(node.id)}
                  variant="standard"
                  expanded={node.id === "agreements"}
                />
              ))}
          </TreeLevel>

          <TreeConnector
            className="mx-auto mt-4 w-full max-w-[720px]"
            slots={3}
            parentOffset={locale === "ar" ? "45%" : "55%"}
          />
          <TreeLevel className="mx-auto grid w-full max-w-[780px] grid-cols-3 gap-4 xl:gap-[30px]">
            {[nodes.sectorial, nodes.minimumWage, nodes.framework]
              .filter((node): node is LibraryNode => Boolean(node))
              .map((node) => (
                <TreeDiagramCard
                  key={node.id}
                  node={node}
                  locale={locale}
                  active={selectedStep === node.id}
                  onClick={() => onSelect(node.id)}
                  variant="child"
                  expanded
                />
              ))}
          </TreeLevel>

          <div className="mx-auto mt-4 grid w-full max-w-[1040px] grid-cols-1 gap-6 md:grid-cols-2 md:gap-[40px]">
            <div>
              <TreeConnector className="mx-auto w-full max-w-[460px]" slots={2} parentOffset="72%" />
              <TreeLevel className="mx-auto grid w-full max-w-[500px] grid-cols-2 gap-[20px]">
                {[nodes.originals, nodes.updated]
                  .filter((node): node is LibraryNode => Boolean(node))
                  .map((node) => (
                    <div key={node.id}>
                      <TreeDiagramCard
                        node={node}
                        locale={locale}
                        active={selectedStep === node.id}
                        onClick={() => onSelect(node.id)}
                        variant="child"
                      />
                    </div>
                  ))}
              </TreeLevel>
            </div>
            <div>
              <TreeConnector className="mx-auto w-full max-w-[460px]" slots={2} parentOffset="25%" />
              <TreeLevel className="mx-auto grid w-full max-w-[500px] grid-cols-2 gap-[20px]">
                {[nodes.nonAgri, nodes.agri]
                  .filter((node): node is LibraryNode => Boolean(node))
                  .map((node) => (
                    <div key={node.id}>
                      <TreeDiagramCard
                        node={node}
                        locale={locale}
                        active={selectedStep === node.id}
                        onClick={() => onSelect(node.id)}
                        variant="child"
                      />
                    </div>
                  ))}
              </TreeLevel>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function SecurityTreeDiagram({
  locale,
  selectedStep,
  onSelect,
}: {
  locale: Locale;
  selectedStep: LibraryStep;
  onSelect: (step: LibraryStep) => void;
}) {
  const nodes = {
    security: getLibraryNode("security"),
    nonAgri: getLibraryNode("security-non-agri"),
    agriOther: getLibraryNode("security-agri-other"),
    accidents: getLibraryNode("security-work-accidents"),
  };

  if (!nodes.security) return null;

  const mobileGroups = [
    { nodes: [nodes.security] },
    { nodes: [nodes.nonAgri, nodes.agriOther, nodes.accidents] },
  ];

  return (
    <section className="relative overflow-hidden rounded-[28px] border border-line bg-[radial-gradient(circle_at_50%_0%,rgba(31,157,145,0.055),transparent_35%),linear-gradient(180deg,#ffffff_0%,#f7f9fa_100%)] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <SocialTreeHeader locale={locale} root={nodes.security} branch="security" />
      <LibraryTreeMobileNav
        groups={mobileGroups}
        locale={locale}
        selectedStep={selectedStep}
        onSelect={onSelect}
      />
      <div className="mt-7 hidden overflow-x-auto pb-4 xl:block">
        <div className="relative mx-auto w-full max-w-[820px] min-w-0">
          <div className="flex justify-center">
            <TreeDiagramCard
              node={nodes.security}
              locale={locale}
              active={selectedStep === "security"}
              onClick={() => onSelect("security")}
              variant="root"
            />
          </div>

          <TreeConnector className="mx-auto mt-4 w-full max-w-[720px]" slots={3} />
          <TreeLevel className="mx-auto grid w-full max-w-[780px] grid-cols-3 gap-4 xl:gap-[30px]">
            {[nodes.nonAgri, nodes.agriOther, nodes.accidents]
              .filter((node): node is LibraryNode => Boolean(node))
              .map((node) => (
                <TreeDiagramCard
                  key={node.id}
                  node={node}
                  locale={locale}
                  active={selectedStep === node.id}
                  onClick={() => onSelect(node.id)}
                  variant="standard"
                />
              ))}
          </TreeLevel>
        </div>
      </div>
    </section>
  );
}

function LibraryTreeMobileNav({
  groups,
  locale,
  selectedStep,
  onSelect,
}: {
  groups: Array<{ label?: string; nodes: Array<LibraryNode | undefined> }>;
  locale: Locale;
  selectedStep: LibraryStep;
  onSelect: (step: LibraryStep) => void;
}) {
  return (
    <div className="mt-6 space-y-4 xl:hidden">
      {groups.map((group, index) => {
        const nodes = group.nodes.filter((node): node is LibraryNode => Boolean(node));
        if (!nodes.length) return null;
        return (
          <div key={index} className="space-y-3">
            {group.label ? (
              <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">{group.label}</p>
            ) : null}
            <div className="grid gap-3">
              {nodes.map((node) => (
                <TreeDiagramCard
                  key={node.id}
                  node={node}
                  locale={locale}
                  active={selectedStep === node.id}
                  onClick={() => onSelect(node.id)}
                  variant={index === 0 ? "root" : "standard"}
                  mobile
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SocialTreeHeader({
  locale,
  root,
  branch,
}: {
  locale: Locale;
  root: LibraryNode;
  branch: "labor" | "security";
}) {
  return (
    <div className="mx-auto flex max-w-[1380px] flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="inline-flex w-fit items-center gap-2 rounded-full bg-surface-2 px-4 py-2 text-sm font-bold text-ink-soft">
        <BookOpen className="h-4 w-4 text-teal" />
        {stepTitle.root[locale]}
      </div>
      <div className="max-w-2xl sm:text-end">
        <h2 className="font-display text-2xl font-extrabold leading-tight text-ink sm:text-[34px]">
          {root.title[locale]}
        </h2>
        <span className="mt-3 inline-block h-1 w-16 rounded-full bg-teal" />
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          {branch === "labor"
            ? locale === "ar"
              ? "مسار تفاعلي لاستكشاف مجلة الشغل، الاتفاقيات، والنصوص المرتبطة بقانون الشغل."
              : "Parcours interactif pour explorer le Code du travail, les conventions et les textes associés."
            : locale === "ar"
              ? "مسار تفاعلي لتنظيم فروع الضمان الاجتماعي حسب الأنظمة وحوادث الشغل."
              : "Parcours interactif pour organiser la sécurité sociale par régimes et accidents du travail."}
        </p>
      </div>
    </div>
  );
}

function TreeLevel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`pt-7 ${className}`}>{children}</div>;
}

function TreeConnector({
  slots,
  className = "",
  parentOffset = "50%",
}: {
  slots: number;
  className?: string;
  parentOffset?: string;
}) {
  const children = Array.from({ length: slots });
  return (
    <div className={`relative h-7 ${className}`}>
      <span
        className="absolute top-0 h-7 w-[1.5px] bg-[#79bdb5]"
        style={{ insetInlineStart: parentOffset }}
      />
      <span className="absolute bottom-0 start-0 end-0 h-[1.5px] rounded-full bg-[#79bdb5]" />
      <span
        className="absolute bottom-[-3px] h-[7px] w-[7px] rounded-full border-[1.5px] border-[#65b5ac] bg-white"
        style={{ insetInlineStart: `calc(${parentOffset} - 3px)` }}
      />
      {children.map((_, index) => {
        const position = slots === 1 ? 50 : (index / (slots - 1)) * 100;
        return (
          <span
            key={index}
            className="absolute bottom-[-27px] h-7 w-[1.5px] bg-[#79bdb5]"
            style={{ insetInlineStart: `${position}%` }}
          />
        );
      })}
    </div>
  );
}

function TreeDiagramCard({
  node,
  locale,
  active,
  onClick,
  variant = "standard",
  expanded = false,
  mobile = false,
}: {
  node: LibraryNode;
  locale: Locale;
  active: boolean;
  onClick: () => void;
  variant?: "root" | "level-one" | "standard" | "child";
  expanded?: boolean;
  mobile?: boolean;
}) {
  const meta = getSocialTreeNodeMeta(node, locale);
  const Icon = meta.icon;
  const isRoot = variant === "root";
  const sizeClass = mobile
    ? "w-full min-h-[96px] rounded-[16px] px-4 py-4"
    : variant === "root"
      ? "w-[360px] min-h-[132px] rounded-[20px] px-6 py-5"
      : variant === "level-one"
        ? "w-[250px] min-h-[128px]"
        : variant === "child"
          ? "w-[240px] min-h-[128px]"
          : "w-[218px] min-h-[136px]";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex flex-col justify-between border text-start transition duration-200 hover:-translate-y-[3px] hover:border-[#7cc9bf] hover:shadow-[0_18px_38px_rgba(15,43,62,0.11),0_4px_10px_rgba(15,43,62,0.05)] ${sizeClass} ${
        isRoot
          ? "border-[1.5px] border-[#15998c] bg-[linear-gradient(145deg,#ffffff_0%,#f8fcfb_100%)] shadow-[0_18px_45px_rgba(16,46,68,0.08),0_4px_12px_rgba(16,46,68,0.05)]"
          : expanded
            ? "rounded-[18px] border-[#78c3ba] bg-[linear-gradient(145deg,#ffffff,#f7fcfb)] p-4 shadow-[0_14px_34px_rgba(20,130,118,0.10),0_2px_8px_rgba(15,43,62,0.04)]"
            : active
              ? "rounded-[18px] border-[#78c3ba] bg-[#f7fcfb] p-4 shadow-[0_14px_34px_rgba(20,130,118,0.10),0_2px_8px_rgba(15,43,62,0.04)]"
              : "rounded-[18px] border-[#d8e2e7] bg-white/95 p-4 shadow-[0_12px_30px_rgba(15,43,62,0.07),0_2px_6px_rgba(15,43,62,0.04)]"
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`grid shrink-0 place-items-center bg-[#e8f6f4] text-[#168d82] ${isRoot ? "h-[52px] w-[52px] rounded-[16px]" : "h-[40px] w-[40px] rounded-[13px]"}`}
        >
          <Icon className={isRoot ? "h-7 w-7" : "h-5 w-5"} strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3
            className={`${isRoot ? "text-[21px] font-extrabold" : "text-[16px] font-bold leading-[1.45]"} font-display text-[#0b2340]`}
          >
            {meta.title}
          </h3>
          <p
            className={`${isRoot ? "mt-1.5 text-[13px] leading-6" : "mt-1.5 line-clamp-2 text-[12px] leading-[1.7]"} text-[#526173]`}
          >
            {meta.description}
          </p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2.5">
        <StatusBadge label={meta.badge} />
        <span className={`${isRoot ? "h-1.5" : "h-1"} flex-1 rounded-full bg-[#d7e0e5]`}>
          <span className="block h-full w-2/3 rounded-full bg-[#15998c]" />
        </span>
      </div>
    </button>
  );
}

function StatusBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex min-h-[25px] shrink-0 items-center rounded-full bg-[#e7f5f3] px-[10px] py-1 text-[11px] font-bold text-[#147f76]">
      {label}
    </span>
  );
}

function getSocialTreeNodeMeta(node: LibraryNode, locale: Locale) {
  const arMeta: Partial<
    Record<LibraryStep, { title: string; description: string; badge: string }>
  > = {
    social: {
      title: "القانون الاجتماعي",
      description: "الإطار القانوني للعلاقات المهنية والعمل والضمان الاجتماعي.",
      badge: "مدخل رئيسي",
    },
    labor: {
      title: "قانون الشغل",
      description: "مجلة الشغل، الأوامر المنظمة، الاتفاقيات المشتركة والاتفاقيات الدولية.",
      badge: "نشط الآن",
    },
    security: {
      title: "قانون الضمان الاجتماعي",
      description: "مسار متخصص لنصوص وتشريعات الضمان الاجتماعي.",
      badge: "مسار جديد",
    },
    "security-non-agri": {
      title: "أجراء القطاع غير الفلاحي",
      description: "نظام الضمان الاجتماعي الخاص بالأجراء في القطاع غير الفلاحي.",
      badge: "متاح",
    },
    "security-agri-other": {
      title: "القطاع الفلاحي وأنظمة أخرى",
      description: "أنظمة التغطية الاجتماعية للقطاع الفلاحي والأنظمة الاجتماعية الخاصة.",
      badge: "متاح",
    },
    "security-work-accidents": {
      title: "حوادث الشغل",
      description: "حوادث الشغل والأمراض المهنية والتعويضات المرتبطة بها.",
      badge: "متاح",
    },
    "labor-code": {
      title: "مجلة الشغل والأوامر المتممة لها",
      description:
        "النصوص الأساسية المنظمة لعلاقات الشغل في تونس مع الأوامر التطبيقية المكملة لها.",
      badge: "متاح",
    },
    "labor-orders": {
      title: "الأوامر المنظمة لمجلة الشغل",
      description: "الأوامر والنصوص التطبيقية المكملة لمجلة الشغل.",
      badge: "قريباً",
    },
    agreements: {
      title: "الاتفاقيات المشتركة",
      description: "الاتفاقيات الإطارية والقطاعية مع النصوص الأصلية والملاحق.",
      badge: "مسار فرعي",
    },
    international: {
      title: "الاتفاقيات الدولية",
      description: "الاتفاقيات الدولية ضمن مسار قانون الشغل.",
      badge: "4 عربية / 37 فرنسية",
    },
    arab: {
      title: "الاتفاقيات العربية",
      description: "الاتفاقيات العربية المتعلقة بعلاقات الشغل والحماية المهنية.",
      badge: "قريباً",
    },
    sectorial: {
      title: "الاتفاقيات المشتركة القطاعية",
      description: "تضم 54 اتفاقية قطاعية مع النصوص والتعديلات.",
      badge: "54 اتفاقية",
    },
    framework: {
      title: "الاتفاقيات المشتركة الإطارية",
      description: "تنقسم إلى القطاع الفلاحي والقطاع غير الفلاحي.",
      badge: "قسمان",
    },
    "minimum-wage": {
      title: "الأجر الأدنى SMIG / SMAG",
      description: "الأجر الأدنى المضمون في القطاع غير الفلاحي والفلاحي.",
      badge: "SMIG / SMAG",
    },
    "sectorial-originals": {
      title: "النص الأصلي والملاحق التعديلية",
      description: "النص الأصلي لكل اتفاقية مع ملاحقها التعديلية.",
      badge: "864 نصاً",
    },
    "sectorial-updated": {
      title: "الاتفاقيات القطاعية المحينة",
      description: "النسخ المحينة لكل اتفاقية قطاعية.",
      badge: "54 محينة",
    },
    "framework-non-agri": {
      title: "القطاع غير الفلاحي",
      description: "الاتفاقية الإطارية الخاصة بالقطاع غير الفلاحي.",
      badge: "إطارية",
    },
    "framework-agri": {
      title: "القطاع الفلاحي",
      description: "الاتفاقية الإطارية الخاصة بالقطاع الفلاحي.",
      badge: "إطارية",
    },
  };

  const fallbackBadge =
    node.count?.[locale] ||
    (node.disabled ? libraryCopy[locale].later : locale === "ar" ? "متاح" : "Disponible");
  const meta = locale === "ar" ? arMeta[node.id] : null;
  return {
    title: meta?.title || node.title[locale],
    description: meta?.description || node.description[locale],
    badge: meta?.badge || fallbackBadge,
    icon: getSocialTreeIcon(node),
  };
}

function getSocialTreeIcon(node: LibraryNode) {
  const icons: Partial<Record<LibraryStep, typeof FileText>> = {
    social: Scale,
    labor: BriefcaseBusiness,
    security: Landmark,
    "security-non-agri": BriefcaseBusiness,
    "security-agri-other": Tractor,
    "security-work-accidents": Heart,
    "labor-code": BookOpen,
    "labor-orders": Files,
    agreements: Network,
    international: Globe2,
    arab: Handshake,
    sectorial: FolderKanban,
    framework: Layers3,
    "minimum-wage": Banknote,
    "sectorial-originals": FileText,
    "sectorial-updated": FolderSync,
    "framework-non-agri": Sprout,
    "framework-agri": Tractor,
  };
  return icons[node.id] || node.icon;
}

function LibraryTreeLevel({
  level,
  locale,
  selectedStep,
  onSelect,
  depth,
}: {
  level: LibraryNode[];
  locale: Locale;
  selectedStep: LibraryStep;
  onSelect: (step: LibraryStep) => void;
  depth: number;
}) {
  return (
    <div className="relative pb-5 last:pb-0">
      <div className="flex justify-center">
        <span className="h-5 w-px bg-teal/50" />
      </div>
      <div className="relative mx-auto max-w-5xl">
        {level.length > 1 ? (
          <span className="absolute start-[8%] end-[8%] top-0 h-px bg-teal/50" />
        ) : null}
        <div
          className={`grid gap-3 pt-5 ${
            level.length === 1
              ? "mx-auto max-w-[15rem]"
              : level.length === 2
                ? "sm:grid-cols-2"
                : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          }`}
        >
          {level.map((node) => (
            <div key={node.id} className="relative flex justify-center">
              <span className="absolute -top-5 h-5 w-px bg-teal/50" />
              <LibraryNodeCard
                node={node}
                locale={locale}
                active={selectedStep === node.id}
                hasChildren={hasLibraryChildren(node.id)}
                depth={depth}
                compact
                onClick={() => onSelect(node.id)}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function LibraryNodeCard({
  node,
  locale,
  active = false,
  hasChildren = false,
  depth = 0,
  compact = false,
  onClick,
}: {
  node: LibraryNode;
  locale: Locale;
  active?: boolean;
  hasChildren?: boolean;
  depth?: number;
  compact?: boolean;
  onClick: () => void;
}) {
  const copy = libraryCopy[locale];
  const Icon = node.icon;
  return (
    <button
      onClick={onClick}
      className={`group ${compact ? "w-[190px] min-h-[116px] rounded-[16px] p-3" : "w-full rounded-[22px] p-4"} border text-start transition-all ${
        active
          ? "border-teal bg-teal/5 shadow-lg shadow-teal/10"
          : node.disabled
            ? "border-line bg-surface-2/70 opacity-80 hover:border-teal"
            : "border-line bg-surface hover:-translate-y-0.5 hover:border-teal hover:shadow-lg hover:shadow-petrol/10"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className={`flex min-w-0 items-start ${compact ? "gap-2" : "gap-3"}`}>
          <span
            className={`${compact ? "rounded-[12px] p-2" : "rounded-[16px] p-2.5"} bg-teal/10 text-teal`}
          >
            <Icon className={`${compact ? "h-4 w-4" : "h-5 w-5"}`} />
          </span>
          <div className="min-w-0">
            <h2
              className={`font-display font-bold text-ink ${compact ? "text-sm leading-5" : "text-lg"}`}
            >
              {node.title[locale]}
            </h2>
            <p
              className={`${compact ? "mt-1 line-clamp-2 text-[11px] leading-5" : "mt-1 line-clamp-2 text-sm leading-6"} text-ink-soft`}
            >
              {node.description[locale]}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          {hasChildren ? (
            <span
              className={`${compact ? "h-6 w-6" : "h-7 w-7"} inline-flex items-center justify-center rounded-full border border-teal/40 bg-teal/10 text-teal`}
            >
              <ChevronDown className={`${compact ? "h-3.5 w-3.5" : "h-4 w-4"}`} />
            </span>
          ) : null}
          {node.count && (
            <span
              className={`${compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"} rounded-full bg-surface-2 font-semibold text-ink-soft`}
            >
              {node.count[locale]}
            </span>
          )}
          {node.disabled && (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-1 text-[11px] text-ink-soft">
              <Lock className="h-3 w-3" />
              {copy.later}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function TerminalIntro({ step, locale }: { step: LibraryStep; locale: Locale }) {
  const copy = libraryCopy[locale];

  return (
    <div className="modern-card rounded-[24px] p-5">
      <p className="text-xs font-semibold text-teal">{copy.selectedPath}</p>
      <h2 className="mt-2 font-display text-2xl font-bold text-ink">{stepTitle[step][locale]}</h2>
      <p className="mt-2 text-sm leading-7 text-ink-soft">
        {copy.terminalDescriptions[step] ?? copy.defaultTerminal}
      </p>
    </div>
  );
}

function EmptyTerminal({ step, locale }: { step: LibraryStep; locale: Locale }) {
  const copy = libraryCopy[locale];

  return (
    <div className="modern-card rounded-[24px] p-8 text-center">
      <FileText className="mx-auto h-9 w-9 text-teal" />
      <h3 className="mt-3 font-display text-xl font-bold text-ink">{copy.emptyTitle}</h3>
      <p className="mx-auto mt-2 max-w-2xl text-sm leading-7 text-ink-soft">
        {copy.emptyBody(stepTitle[step][locale])}
      </p>
    </div>
  );
}
