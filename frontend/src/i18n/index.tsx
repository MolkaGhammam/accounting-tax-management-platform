import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { dict, type Locale, type Dict } from "./dict";

interface I18nCtx {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: Dict;
  dir: "rtl" | "ltr";
}

const Ctx = createContext<I18nCtx | null>(null);

function readInitial(): Locale {
  if (typeof window === "undefined") return "ar";
  const stored = window.localStorage.getItem("locale");
  return stored === "fr" ? "fr" : "ar";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("ar");

  useEffect(() => {
    setLocaleState(readInitial());
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  function setLocale(l: Locale) {
    setLocaleState(l);
    if (typeof window !== "undefined") window.localStorage.setItem("locale", l);
  }

  const value: I18nCtx = {
    locale,
    setLocale,
    t: dict[locale],
    dir: locale === "ar" ? "rtl" : "ltr",
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}

export function useT() {
  return useI18n().t;
}
