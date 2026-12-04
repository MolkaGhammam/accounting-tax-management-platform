const PERSONAL_DISMISSAL_QUESTION =
  /(?:هل\s+(?:كان\s+)?فصلي|هل\s+تم\s+فصلي|فصلني\s+المؤجر|طردني\s+المؤجر|فصلي[^؟?]{0,40}(?:قانوني|قانونية)|mon\s+licenciement\s+est[- ]il\s+l[eé]gal|ai-je\s+[eé]t[eé]\s+licenci[eé](?:e)?\s+l[eé]galement)/iu;

const FACT_TESTS = Object.freeze({
  contractType:
    /\bcdi\b|\bcdd\b|\bcivp\b|\bsivp\b|عقد[^.،؛\n]{0,35}(?:غير\s+(?:معين|محدد)\s+المدة|معين\s+المدة|محدد\s+المدة)|contrat[^.،؛\n]{0,45}(?:dur[eé]e\s+(?:in)?d[eé]termin[eé]e)/iu,
  terminationReason:
    /(?:سبب|مبرر|خط[أإ] فادح|غياب|سرقة|عنف|رفض|إهمال|insuffisance|faute|motif|raison)[^.،؛\n]{0,80}/iu,
  noticeDetails:
    /(?:دون|بدون|مع|عبر|بواسطة)?\s*(?:إعلام|اعلام|إشعار|اشعار|رسالة\s+مضمونة|شفهي|شفويا|شفويًا|كتابي|كتابيا|كتابيًا|préavis|lettre\s+recommand[eé]e|oralement|par\s+[eé]crit)/iu,
  terminationDate:
    /(?:تاريخ|يوم)\s*(?:الفصل|الطرد|إنهاء|انهاء)?\s*[:=]?\s*\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\b\d{4}-\d{2}-\d{2}\b|(?:أمس|اليوم|منذ\s+\d+\s+(?:أيام|ايام|أسابيع|اسابيع|أشهر|اشهر))|date\s+(?:du\s+)?licenciement\s*[:=]?\s*\d/iu,
});

function userFactText(request, context) {
  const history = (context.history || [])
    .filter((item) => item.role === "user")
    .map((item) => item.body)
    .join("\n");
  return `${history}\n${context.quickFacts || ""}\n${request.message || ""}`;
}

function missingDefinition(field, locale) {
  const definitions = {
    contractType: {
      ar: ["نوع عقد الشغل", "حدد هل العقد معين المدة أو غير معين المدة أو من نوع آخر."],
      fr: [
        "Type du contrat",
        "Précisez si le contrat est à durée déterminée, indéterminée ou d'un autre type.",
      ],
    },
    terminationReason: {
      ar: ["سبب الفصل المعلن", "اذكر السبب الذي قدمه المؤجر، أو وضح أنه لم يقدم أي سبب."],
      fr: [
        "Motif annoncé du licenciement",
        "Indiquez le motif donné par l'employeur, ou précisez qu'aucun motif n'a été fourni.",
      ],
    },
    noticeDetails: {
      ar: ["طريقة الإعلام بالفصل", "وضح هل وقع الإعلام كتابياً أو شفوياً أو لم يقع، ومتى تم ذلك."],
      fr: [
        "Modalités de notification",
        "Précisez si la notification était écrite, orale ou absente, ainsi que sa date.",
      ],
    },
    terminationDate: {
      ar: ["تاريخ الفصل أو انتهاء العمل", "التاريخ ضروري لتقييم الآجال والإجراءات المنطبقة."],
      fr: [
        "Date du licenciement ou de fin du travail",
        "La date est nécessaire pour vérifier les délais et la procédure applicable.",
      ],
    },
  };
  const [label, reason] = definitions[field][locale === "fr" ? "fr" : "ar"];
  return { field, label, reason };
}

export function assessWorkRequestReadiness({ request, intent, context }) {
  if (!["legal_question", "case_analysis"].includes(intent)) return [];
  if (!PERSONAL_DISMISSAL_QUESTION.test(String(request.message || ""))) return [];
  const facts = userFactText(request, context);
  return Object.entries(FACT_TESTS)
    .filter(([, pattern]) => !pattern.test(facts))
    .map(([field]) => missingDefinition(field, request.locale));
}
