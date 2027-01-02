import type { Agent } from "./engine/types.ts";
import { day, money } from "./engine/format.ts";
import { t } from "./engine/i18n.ts";
import type { Saved } from "./store.ts";

export type Section = "controls" | "promise" | "curve" | "creators" | "trends" | "evidence" | "versions" | "target" | "standins" | "stress" | "calendar";
export const SECTIONS: [Section, string][] = [
  ["controls", "Controls"], ["promise", "What you can promise"], ["target", "Work back from a target"], ["curve", "More or less money"], ["standins", "If someone says no"], ["stress", "If things go wrong"], ["calendar", "Launch calendar"], ["creators", "Everyone I compared"],
  ["trends", "Where topics are heading"], ["evidence", "Reasons and risks"], ["versions", "Versions of this plan"],
];
const AGENTS: [Agent, string, string][] = [["trend", "Trend Scout", "Follows topics"], ["intel", "Influencer Intel", "Forecasts views"], ["audit", "Campaign Auditor", "Questions odd numbers"]];

/** Everything the manager can show, hide, switch off, keep or take away. */
export function Sidebar({ open, shown, onShow, off, onAgent, busy, saved, onOpen, onForget, acts, onClose }: {
  open: boolean; shown: Section[]; onShow: (s: Section) => void; off: Agent[]; onAgent: (a: Agent) => void; busy: boolean;
  saved: Saved[]; onOpen: (s: Saved) => void; onForget: (s: Saved) => void; acts: [string, () => void][]; onClose: () => void;
}) {
  const jump = (id: string) => { onClose(); setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 30); };
  return (
    <aside className={"side" + (open ? " open" : "")} aria-label={t("Options")}>
      <button className="plain shut" onClick={onClose}>{t("Close")}</button>
      <section>
        <h2>{t("On this page")}</h2>
        <ul>
          <li><button className="jump" onClick={() => jump("plan")}>{t("The plan")}</button></li>
          {SECTIONS.map(([id, name]) => {
            const on = shown.includes(id);
            return <li key={id}><button className="jump" disabled={!on} onClick={() => jump(id)}>{t(name)}</button><Switch on={on} label={t(name)} onFlip={() => onShow(id)} /></li>;
          })}
        </ul>
      </section>
      <section>
        <h2>{t("Agents at work")}</h2>
        <p className="soft">{t("Switch one off to see what the plan would be without it.")}</p>
        <ul>{AGENTS.map(([id, name, does]) => <li key={id}><span>{name}<small>{t(does)}</small></span><Switch on={!off.includes(id)} label={name} disabled={busy} onFlip={() => onAgent(id)} /></li>)}</ul>
      </section>
      <section>
        <h2>{t("Keep and share")}</h2>
        <ul>{acts.map(([name, go]) => <li key={name}><button className="jump" onClick={go}>{name}</button></li>)}</ul>
      </section>
      <section>
        <h2>{t("Saved plans")}</h2>
        {!saved.length && <p className="soft">{t("Plans you save stay on this device. No account needed.")}</p>}
        <ul>{saved.map((s) => <li key={s.at}><button className="jump" disabled={busy} onClick={() => { onClose(); onOpen(s); }}>{s.name || t("Untitled plan")}<small>{money(s.brief.budget)}, {day(new Date(s.at - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10))}</small></button>
          <button className="forget" aria-label={t("Delete {name}", { name: s.name || t("Untitled plan") })} onClick={() => onForget(s)}>×</button></li>)}</ul>
      </section>
    </aside>
  );
}

export function Switch({ on, label, onFlip, disabled }: { on: boolean; label: string; onFlip: () => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" disabled={disabled} onClick={onFlip}><i /></button>;
}
