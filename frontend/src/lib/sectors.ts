import type { LucideIcon } from "lucide-react";
import {
  Hotel,
  Landmark,
  HardHat,
  Cpu,
  Wheat,
  ShoppingCart,
  GraduationCap,
  Bus,
  Shirt,
  HeartPulse,
  BookOpen,
} from "lucide-react";

export type SectorKey =
  | "code"
  | "hotel"
  | "bank"
  | "construction"
  | "it"
  | "food"
  | "retail"
  | "education"
  | "transport"
  | "textile"
  | "health";

export interface SectorMeta {
  key: SectorKey;
  ar: string;
  fr: string;
  icon: LucideIcon;
  colorVar: string;
}

export const SECTORS: Record<SectorKey, SectorMeta> = {
  code: {
    key: "code",
    ar: "مجلة الشغل",
    fr: "Code du travail",
    icon: BookOpen,
    colorVar: "--sector-code",
  },
  hotel: {
    key: "hotel",
    ar: "الفندقة والسياحة",
    fr: "Hôtellerie & tourisme",
    icon: Hotel,
    colorVar: "--sector-hotel",
  },
  bank: {
    key: "bank",
    ar: "البنوك والمؤسسات المالية",
    fr: "Banques",
    icon: Landmark,
    colorVar: "--sector-bank",
  },
  construction: {
    key: "construction",
    ar: "البناء والأشغال العامة",
    fr: "BTP",
    icon: HardHat,
    colorVar: "--sector-construction",
  },
  it: { key: "it", ar: "تكنولوجيا المعلومات", fr: "TIC", icon: Cpu, colorVar: "--sector-it" },
  food: {
    key: "food",
    ar: "الصناعات الغذائية",
    fr: "Agroalimentaire",
    icon: Wheat,
    colorVar: "--sector-food",
  },
  retail: {
    key: "retail",
    ar: "تجارة الجملة والتفصيل",
    fr: "Commerce",
    icon: ShoppingCart,
    colorVar: "--sector-retail",
  },
  education: {
    key: "education",
    ar: "التعليم الخاص",
    fr: "Enseignement privé",
    icon: GraduationCap,
    colorVar: "--sector-education",
  },
  transport: {
    key: "transport",
    ar: "النقل",
    fr: "Transport",
    icon: Bus,
    colorVar: "--sector-transport",
  },
  textile: {
    key: "textile",
    ar: "النسيج والملابس",
    fr: "Textile",
    icon: Shirt,
    colorVar: "--sector-textile",
  },
  health: {
    key: "health",
    ar: "الصحة الخاصة",
    fr: "Santé privée",
    icon: HeartPulse,
    colorVar: "--sector-health",
  },
};

export function getSector(key: string | null | undefined): SectorMeta {
  if (key && key in SECTORS) return SECTORS[key as SectorKey];
  return SECTORS.code;
}

export const ALL_SECTORS: SectorMeta[] = Object.values(SECTORS);
