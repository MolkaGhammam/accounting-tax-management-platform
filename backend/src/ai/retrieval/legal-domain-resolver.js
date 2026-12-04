import { normalizeArabic } from "../../utils.js";

const DOMAIN_RULES = Object.freeze([
  {
    id: "labor",
    pattern:
      /(?:شغل|عمل|عامل|أجير|اجير|مؤجر|مشغل|أجر|اجر|راتب|عقد\s+الشغل|طرد|فصل|تشغيل|licenciement|travail|emploi|salari[eé]|employeur|salaire|contrat\s+de\s+travail)/iu,
  },
  {
    id: "occupational_safety",
    pattern:
      /(?:سلامة\s+مهنية|صحة\s+مهنية|حادث\s+شغل|إصابة|اصابة|ضرر\s+جسدي|اعتداء|عنف|ضرب|تعنيف|تحرش|تهديد|sant[eé]\s+au\s+travail|s[eé]curit[eé]\s+au\s+travail|accident\s+du\s+travail|violence|agression|harc[eè]lement)/iu,
  },
  {
    id: "criminal",
    pattern:
      /(?:اعتداء|عنف|ضرب|جرح|تهديد|ابتزاز|سرقة|تزوير|جريمة|جزائي|عقوبة|agression|violence|blessure|menace|vol|faux|p[eé]nal|infraction)/iu,
  },
  {
    id: "social_security",
    pattern:
      /(?:ضمان\s+اجتماعي|تقاعد|جراية|cnss|تغطية\s+اجتماعية|s[eé]curit[eé]\s+sociale|retraite|pension)/iu,
  },
  {
    id: "tax",
    pattern: /(?:ضريب|جبائ|أداء|اداء|irpp|fiscal|imp[oô]t|taxe|tva)/iu,
  },
  {
    id: "business",
    pattern:
      /(?:تأسيس\s+شركة|تاسيس\s+شركة|سجل\s+تجاري|شركة\s+ناشئة|حوكمة|إفلاس|افلاس|تجاري|commerce|commercial|soci[eé]t[eé]|startup|faillite|registre\s+de\s+commerce)/iu,
  },
  {
    id: "collective_agreement",
    pattern: /(?:اتفاقية\s+مشتركة|اتفاقية\s+قطاعية|convention\s+collective|accord\s+collectif)/iu,
  },
]);

export function resolveLegalDomains(question) {
  const text = String(question || "");
  const normalized = normalizeArabic(text);
  const matched = DOMAIN_RULES.filter((rule) => rule.pattern.test(text));
  const domains = matched.map((rule) => rule.id);
  return {
    strategy: "multi_domain_signals",
    domains: domains.length ? domains : ["general"],
    primaryDomain: domains[0] || "general",
    confidence: domains.length ? Math.min(0.95, 0.55 + domains.length * 0.1) : 0.3,
    normalizedQuestion: normalized,
  };
}
