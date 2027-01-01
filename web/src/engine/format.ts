const trim = (n: number, d: number) => n.toFixed(d).replace(/\.0+$|(\.\d*?)0+$/, "$1");

/** ₹10,00,000 */
export const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/** ₹10 lakh, ₹35,000 */
export const money = (n: number) =>
  n >= 1e7 ? `₹${trim(n / 1e7, 2)} crore` : n >= 1e5 ? `₹${trim(n / 1e5, 2)} lakh` : rupees(n);

/** 31.5 lakh, 84,000 */
export const count = (n: number) =>
  n >= 1e7 ? `${trim(n / 1e7, n >= 1e8 ? 1 : 2)} crore` : n >= 1e5 ? `${trim(n / 1e5, n >= 1e6 ? 1 : 2)} lakh`
    : (n >= 1e4 ? Math.round(n / 1e3) * 1e3 : n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n)).toLocaleString("en-IN");

export const percent = (x: number) => `${Math.abs(Math.round(x * 100))}%`;
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
export const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
