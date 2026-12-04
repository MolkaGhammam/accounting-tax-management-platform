import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Digits only (integers). Rejects letters, signs, commas, etc. */
export function sanitizeDigits(value: string, maxLen?: number): string {
  const digits = value.replace(/\D/g, "");
  return maxLen != null ? digits.slice(0, maxLen) : digits;
}

/** Non-negative decimal: digits + at most one `.`, capped fraction digits. */
export function sanitizeDecimal(value: string, maxDecimals = 3): string {
  let cleaned = value.replace(/[^\d.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  const intPart = cleaned.slice(0, firstDot);
  const frac = cleaned
    .slice(firstDot + 1)
    .replace(/\./g, "")
    .slice(0, Math.max(0, maxDecimals));
  return `${intPart}.${frac}`;
}
