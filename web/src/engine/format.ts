import { INDIAN, language, locale, rightToLeft, t } from "./i18n.ts";

/** keep "₹3.31" or "−9%" in one piece inside right-to-left text */
export const solid = (s: string) => (rightToLeft() ? `\u2066${s}\u2069` : s);
const trim = (n: number, d: number) => n.toFixed(d).replace(/\.0+$|(\.\d*?)0+$/, "$1");
const compact = (n: number) => new Intl.NumberFormat(locale(), { notation: "compact", maximumSignificantDigits: 3 }).format(n);

/** ₹10,00,000 */
export const rupees = (n: number) => solid("₹" + Math.round(n).toLocaleString(INDIAN.has(language()) ? "en-IN" : locale()));

/** ₹10 lakh, ₹35,000 */
export const money = (n: number) =>
  !INDIAN.has(language()) ? (n >= 1e5 ? `₹${compact(n)}` : rupees(n))
    : n >= 1e7 ? `${solid("₹" + trim(n / 1e7, 2))} ${t("crore")}` : n >= 1e5 ? `${solid("₹" + trim(n / 1e5, 2))} ${t("lakh")}` : rupees(n);

/** 31.5 lakh, 84,000 */
export const count = (n: number) =>
  n >= 1e5 && !INDIAN.has(language()) ? compact(n)
    : n >= 1e7 ? `${trim(n / 1e7, n >= 1e8 ? 1 : 2)} ${t("crore")}` : n >= 1e5 ? `${trim(n / 1e5, n >= 1e6 ? 1 : 2)} ${t("lakh")}`
      : (n >= 1e4 ? Math.round(n / 1e3) * 1e3 : n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n)).toLocaleString(INDIAN.has(language()) ? "en-IN" : locale());

const pc = (x: number) => `${Math.abs(Math.round(x * 100))}%`;
export const percent = (x: number) => solid(pc(x));
export const signed = (x: number) => solid(`${x < 0 ? "−" : "+"}${pc(x)}`);
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export const list = (xs: string[]) => new Intl.ListFormat(locale()).format(xs);
export const capital = (s: string) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s);
export const day = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
