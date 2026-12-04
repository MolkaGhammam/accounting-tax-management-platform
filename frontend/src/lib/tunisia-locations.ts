/** Gouvernorats et principales villes (code postal officiel du chef-lieu / ville). */

export type TunisiaCity = {
  name: string;
  postalCode: string;
};

export const TUNISIA_GOVERNORATES = [
  "Tunis",
  "Ariana",
  "Ben Arous",
  "Manouba",
  "Nabeul",
  "Zaghouan",
  "Bizerte",
  "Béja",
  "Jendouba",
  "Le Kef",
  "Siliana",
  "Sousse",
  "Monastir",
  "Mahdia",
  "Sfax",
  "Kairouan",
  "Kasserine",
  "Sidi Bouzid",
  "Gabès",
  "Médenine",
  "Tataouine",
  "Gafsa",
  "Tozeur",
  "Kébili",
] as const;

export type TunisiaGovernorate = (typeof TUNISIA_GOVERNORATES)[number];

export const TUNISIA_CITIES_BY_GOVERNORATE: Record<TunisiaGovernorate, TunisiaCity[]> = {
  Tunis: [
    { name: "Tunis", postalCode: "1000" },
    { name: "Bab Bhar", postalCode: "1000" },
    { name: "Bab Souika", postalCode: "1006" },
    { name: "Cité El Khadra", postalCode: "1003" },
    { name: "El Menzah", postalCode: "1004" },
    { name: "El Omrane", postalCode: "1005" },
    { name: "Ettahrir", postalCode: "2042" },
    { name: "Ezzouhour", postalCode: "2052" },
    { name: "Jebel Jelloud", postalCode: "2023" },
    { name: "La Goulette", postalCode: "2060" },
    { name: "La Marsa", postalCode: "2070" },
    { name: "Le Bardo", postalCode: "2000" },
    { name: "Le Kram", postalCode: "2015" },
    { name: "Médina", postalCode: "1006" },
    { name: "Sidi Belhassen", postalCode: "1008" },
    { name: "Sidi Hassine", postalCode: "1095" },
  ],
  Ariana: [
    { name: "Ariana", postalCode: "2080" },
    { name: "Ettadhamen", postalCode: "2041" },
    { name: "Kalâat el-Andalous", postalCode: "2022" },
    { name: "La Soukra", postalCode: "2036" },
    { name: "Mnihla", postalCode: "2091" },
    { name: "Raoued", postalCode: "2081" },
    { name: "Sidi Thabet", postalCode: "2020" },
  ],
  "Ben Arous": [
    { name: "Ben Arous", postalCode: "2013" },
    { name: "Bou Mhel el-Bassatine", postalCode: "2097" },
    { name: "El Mourouj", postalCode: "2074" },
    { name: "Ezzahra", postalCode: "2034" },
    { name: "Fouchana", postalCode: "2082" },
    { name: "Hammam Chott", postalCode: "1164" },
    { name: "Hammam Lif", postalCode: "2050" },
    { name: "Mohamedia", postalCode: "1145" },
    { name: "Mégrine", postalCode: "2033" },
    { name: "Mornag", postalCode: "2090" },
    { name: "Rades", postalCode: "2040" },
  ],
  Manouba: [
    { name: "Manouba", postalCode: "2010" },
    { name: "Den Den", postalCode: "2011" },
    { name: "Douar Hicher", postalCode: "2086" },
    { name: "El Battan", postalCode: "1114" },
    { name: "Mornaguia", postalCode: "1110" },
    { name: "Oued Ellil", postalCode: "2021" },
    { name: "Tebourba", postalCode: "1130" },
  ],
  Nabeul: [
    { name: "Nabeul", postalCode: "8000" },
    { name: "Béni Khiar", postalCode: "8021" },
    { name: "Dar Chaâbane", postalCode: "8011" },
    { name: "El Haouaria", postalCode: "8046" },
    { name: "Grombalia", postalCode: "8030" },
    { name: "Hammamet", postalCode: "8050" },
    { name: "Kelibia", postalCode: "8090" },
    { name: "Korba", postalCode: "8070" },
    { name: "Menzel Temime", postalCode: "8080" },
    { name: "Soliman", postalCode: "8020" },
  ],
  Zaghouan: [
    { name: "Zaghouan", postalCode: "1100" },
    { name: "El Fahs", postalCode: "1140" },
    { name: "Nadhour", postalCode: "1160" },
    { name: "Zriba", postalCode: "1121" },
  ],
  Bizerte: [
    { name: "Bizerte", postalCode: "7000" },
    { name: "Ghar El Melh", postalCode: "7033" },
    { name: "Mateur", postalCode: "7030" },
    { name: "Menzel Bourguiba", postalCode: "7050" },
    { name: "Menzel Jemil", postalCode: "7035" },
    { name: "Ras Jebel", postalCode: "7070" },
    { name: "Sejnane", postalCode: "7010" },
    { name: "Tinja", postalCode: "7032" },
  ],
  Béja: [
    { name: "Béja", postalCode: "9000" },
    { name: "Amdoun", postalCode: "9030" },
    { name: "Goubellat", postalCode: "9080" },
    { name: "Medjez el-Bab", postalCode: "9070" },
    { name: "Nefza", postalCode: "9010" },
    { name: "Téboursouk", postalCode: "9040" },
  ],
  Jendouba: [
    { name: "Jendouba", postalCode: "8100" },
    { name: "Aïn Draham", postalCode: "8130" },
    { name: "Bou Salem", postalCode: "8170" },
    { name: "Fernana", postalCode: "8140" },
    { name: "Ghardimaou", postalCode: "8160" },
    { name: "Tabarka", postalCode: "8110" },
  ],
  "Le Kef": [
    { name: "Le Kef", postalCode: "7100" },
    { name: "Dahmani", postalCode: "7170" },
    { name: "Jérissa", postalCode: "7110" },
    { name: "Kalâat Khasba", postalCode: "7113" },
    { name: "Nebeur", postalCode: "7112" },
    { name: "Tajerouine", postalCode: "7120" },
  ],
  Siliana: [
    { name: "Siliana", postalCode: "6100" },
    { name: "Bargou", postalCode: "6170" },
    { name: "Bou Arada", postalCode: "6180" },
    { name: "Gaâfour", postalCode: "6110" },
    { name: "Kesra", postalCode: "6131" },
    { name: "Makthar", postalCode: "6140" },
  ],
  Sousse: [
    { name: "Sousse", postalCode: "4000" },
    { name: "Akouda", postalCode: "4022" },
    { name: "Enfidha", postalCode: "4030" },
    { name: "Hammam Sousse", postalCode: "4011" },
    { name: "Kalâa Kebira", postalCode: "4060" },
    { name: "Kalâa Seghira", postalCode: "4021" },
    { name: "Msaken", postalCode: "4070" },
    { name: "Sidi Bou Ali", postalCode: "4040" },
  ],
  Monastir: [
    { name: "Monastir", postalCode: "5000" },
    { name: "Bekalta", postalCode: "5090" },
    { name: "Bembla", postalCode: "5021" },
    { name: "Jemmal", postalCode: "5020" },
    { name: "Ksar Hellal", postalCode: "5070" },
    { name: "Moknine", postalCode: "5050" },
    { name: "Sahline", postalCode: "5012" },
    { name: "Téboulba", postalCode: "5080" },
  ],
  Mahdia: [
    { name: "Mahdia", postalCode: "5100" },
    { name: "Bou Merdes", postalCode: "5110" },
    { name: "Chebba", postalCode: "5170" },
    { name: "El Jem", postalCode: "5160" },
    { name: "Ksour Essef", postalCode: "5180" },
    { name: "Ouled Chamekh", postalCode: "5121" },
  ],
  Sfax: [
    { name: "Sfax", postalCode: "3000" },
    { name: "Agareb", postalCode: "3030" },
    { name: "El Hencha", postalCode: "3012" },
    { name: "Jebeniana", postalCode: "3070" },
    { name: "Kerkennah", postalCode: "3074" },
    { name: "Mahrès", postalCode: "3060" },
    { name: "Sakiet Eddaïer", postalCode: "3011" },
    { name: "Sakiet Ezzit", postalCode: "3021" },
  ],
  Kairouan: [
    { name: "Kairouan", postalCode: "3100" },
    { name: "Bou Hajla", postalCode: "3110" },
    { name: "Chebika", postalCode: "3120" },
    { name: "Haffouz", postalCode: "3140" },
    { name: "Nasrallah", postalCode: "3170" },
    { name: "Oueslatia", postalCode: "3121" },
  ],
  Kasserine: [
    { name: "Kasserine", postalCode: "1200" },
    { name: "Fériana", postalCode: "1240" },
    { name: "Foussana", postalCode: "1220" },
    { name: "Sbeitla", postalCode: "1250" },
    { name: "Sbiba", postalCode: "1270" },
    { name: "Thala", postalCode: "1210" },
  ],
  "Sidi Bouzid": [
    { name: "Sidi Bouzid", postalCode: "9100" },
    { name: "Bir El Hafey", postalCode: "9110" },
    { name: "Jilma", postalCode: "9120" },
    { name: "Meknassy", postalCode: "9140" },
    { name: "Menzel Bouzaiane", postalCode: "9113" },
    { name: "Regueb", postalCode: "9170" },
  ],
  Gabès: [
    { name: "Gabès", postalCode: "6000" },
    { name: "El Hamma", postalCode: "6020" },
    { name: "Mareth", postalCode: "6040" },
    { name: "Matmata", postalCode: "6070" },
    { name: "Métouia", postalCode: "6010" },
  ],
  Médenine: [
    { name: "Médenine", postalCode: "4100" },
    { name: "Ben Gardane", postalCode: "4160" },
    { name: "Beni Khedache", postalCode: "4130" },
    { name: "Djerba - Houmt Souk", postalCode: "4180" },
    { name: "Djerba - Midoun", postalCode: "4116" },
    { name: "Zarzis", postalCode: "4170" },
  ],
  Tataouine: [
    { name: "Tataouine", postalCode: "3200" },
    { name: "Bir Lahmar", postalCode: "3211" },
    { name: "Ghomrassen", postalCode: "3220" },
    { name: "Remada", postalCode: "3240" },
  ],
  Gafsa: [
    { name: "Gafsa", postalCode: "2100" },
    { name: "El Guettar", postalCode: "2131" },
    { name: "Métlaoui", postalCode: "2130" },
    { name: "Moularès", postalCode: "2111" },
    { name: "Redeyef", postalCode: "2120" },
    { name: "Sened", postalCode: "2140" },
  ],
  Tozeur: [
    { name: "Tozeur", postalCode: "2200" },
    { name: "Degache", postalCode: "2260" },
    { name: "Nefta", postalCode: "2240" },
    { name: "Tameghza", postalCode: "2214" },
  ],
  Kébili: [
    { name: "Kébili", postalCode: "4200" },
    { name: "Douz", postalCode: "4260" },
    { name: "El Faouar", postalCode: "4221" },
    { name: "Souk Lahad", postalCode: "4211" },
  ],
};

export function citiesForGovernorate(governorate: string): TunisiaCity[] {
  if (!governorate) return [];
  const key = TUNISIA_GOVERNORATES.find(
    (item) => item.toLowerCase() === governorate.trim().toLowerCase(),
  );
  return key ? TUNISIA_CITIES_BY_GOVERNORATE[key] : [];
}

export function resolvePostalCode(governorate: string, city: string): string | null {
  const cities = citiesForGovernorate(governorate);
  const match = cities.find((item) => item.name.toLowerCase() === city.trim().toLowerCase());
  return match?.postalCode ?? null;
}

export const WEEKLY_HOURS_OPTIONS = [
  { value: "40", labelFr: "40 h", labelAr: "40 ساعة" },
  { value: "48", labelFr: "48 h", labelAr: "48 ساعة" },
] as const;

export const REST_DAY_OPTIONS = [
  { value: "dimanche", labelFr: "Dimanche", labelAr: "الأحد" },
  { value: "vendredi", labelFr: "Vendredi", labelAr: "الجمعة" },
  { value: "samedi", labelFr: "Samedi", labelAr: "السبت" },
] as const;

export const GOVERNORATE_LABELS: Record<
  TunisiaGovernorate,
  { fr: string; ar: string }
> = {
  Tunis: { fr: "Tunis", ar: "تونس" },
  Ariana: { fr: "Ariana", ar: "أريانة" },
  "Ben Arous": { fr: "Ben Arous", ar: "بن عروس" },
  Manouba: { fr: "Manouba", ar: "منوبة" },
  Nabeul: { fr: "Nabeul", ar: "نابل" },
  Zaghouan: { fr: "Zaghouan", ar: "زغوان" },
  Bizerte: { fr: "Bizerte", ar: "بنزرت" },
  Béja: { fr: "Béja", ar: "باجة" },
  Jendouba: { fr: "Jendouba", ar: "جندوبة" },
  "Le Kef": { fr: "Le Kef", ar: "الكاف" },
  Siliana: { fr: "Siliana", ar: "سليانة" },
  Sousse: { fr: "Sousse", ar: "سوسة" },
  Monastir: { fr: "Monastir", ar: "المنستير" },
  Mahdia: { fr: "Mahdia", ar: "المهدية" },
  Sfax: { fr: "Sfax", ar: "صفاقس" },
  Kairouan: { fr: "Kairouan", ar: "القيروان" },
  Kasserine: { fr: "Kasserine", ar: "القصرين" },
  "Sidi Bouzid": { fr: "Sidi Bouzid", ar: "سيدي بوزيد" },
  Gabès: { fr: "Gabès", ar: "قابس" },
  Médenine: { fr: "Médenine", ar: "مدنين" },
  Tataouine: { fr: "Tataouine", ar: "تطاوين" },
  Gafsa: { fr: "Gafsa", ar: "قفصة" },
  Tozeur: { fr: "Tozeur", ar: "توزر" },
  Kébili: { fr: "Kébili", ar: "قبلي" },
};

/** Normalise « 40 h », « 40 ساعة », etc. → « 40 » | « 48 ». */
export function normalizeWeeklyHours(value: string | null | undefined): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/\b48\b/.test(raw) || raw.includes("48")) return "48";
  if (/\b40\b/.test(raw) || raw.includes("40")) return "40";
  return raw;
}

/** Normalise Dimanche / الأحد / sunday → dimanche. */
export function normalizeRestDay(value: string | null | undefined): string {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (raw === "dimanche" || raw === "الأحد" || raw === "sunday" || raw.includes("dimanche")) {
    return "dimanche";
  }
  if (raw === "vendredi" || raw === "الجمعة" || raw === "friday" || raw.includes("vendredi")) {
    return "vendredi";
  }
  if (raw === "samedi" || raw === "السبت" || raw === "saturday" || raw.includes("samedi")) {
    return "samedi";
  }
  const exact = REST_DAY_OPTIONS.find((item) => item.value === raw);
  return exact ? exact.value : String(value || "").trim();
}

export function weeklyHoursLabel(value: string, locale: "ar" | "fr"): string {
  const key = normalizeWeeklyHours(value);
  const opt = WEEKLY_HOURS_OPTIONS.find((item) => item.value === key);
  if (!opt) return value;
  return locale === "ar" ? opt.labelAr : opt.labelFr;
}

export function restDayLabel(value: string, locale: "ar" | "fr"): string {
  const key = normalizeRestDay(value);
  const opt = REST_DAY_OPTIONS.find((item) => item.value === key);
  if (!opt) return value;
  return locale === "ar" ? opt.labelAr : opt.labelFr;
}

export function governorateLabel(value: string, locale: "ar" | "fr"): string {
  const key = TUNISIA_GOVERNORATES.find(
    (item) => item.toLowerCase() === String(value || "").trim().toLowerCase(),
  );
  if (!key) return value;
  return locale === "ar" ? GOVERNORATE_LABELS[key].ar : GOVERNORATE_LABELS[key].fr;
}

/** Nettoie titres issus de fichiers (underscores, espaces multiples). */
export function formatAgreementLabel(value: string | null | undefined): string {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
