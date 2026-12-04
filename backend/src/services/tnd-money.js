import { Decimal } from "decimal.js";

const TndDecimal = Decimal.clone({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

const ZERO = new TndDecimal(0);

/**
 * Convertit une valeur de formulaire ou de base de données en décimal.
 *
 * Le comportement historique est conservé pour les valeurs absentes ou
 * invalides : elles valent zéro. Les validations métier restent responsables
 * de refuser ces valeurs avant la validation fiscale du document.
 */
export function decimalOrZero(value) {
  if (value instanceof TndDecimal) {
    return value;
  }

  if (
    value === null ||
    value === undefined ||
    String(value).trim() === ""
  ) {
    return ZERO;
  }

  try {
    const parsed = new TndDecimal(String(value).trim());
    return parsed.isFinite() ? parsed : ZERO;
  } catch {
    return ZERO;
  }
}

export function roundTndDecimal(value) {
  return decimalOrZero(value).toDecimalPlaces(
    3,
    TndDecimal.ROUND_HALF_UP,
  );
}

export function decimalToNumber(value) {
  return Number(decimalOrZero(value).toString());
}

export function roundTnd(value) {
  return decimalToNumber(roundTndDecimal(value));
}

export function sumTnd(values) {
  const total = values.reduce(
    (sum, value) => sum.plus(decimalOrZero(value)),
    ZERO,
  );

  return roundTnd(total);
}

