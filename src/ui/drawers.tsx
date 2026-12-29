import { useEffect, useRef, type ReactNode } from 'react';
import { ASSUMPTIONS, DEFAULTS, GROUPS, lakh, num, PART_WEIGHT_KEYS, PART_WEIGHT_NAME, SOURCE_LABEL, WEIGHT_KEYS, WEIGHT_NAME, type Assumption, type Settings } from '@first-light/core';
import { Do, Fader, Foot, useUi } from './bits';
import { cap } from './say';

const Drawer = ({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) => {
  const { openPanel, phone } = useUi(), box = useRef<HTMLElement>(null), was = useRef(document.activeElement as HTMLElement | null); useEffect(() => { box.current?.focus({ preventScroll: true }); const back = was.current; return () => back?.focus?.({ preventScroll: true }); }, []);
  return <aside ref={box} className={`drawer${wide ? ' wide' : ''}`} role="dialog" aria-label={title} tabIndex={-1}><header><h2>{title}</h2><Do run={() => openPanel(null)}>Close</Do></header><div className="drawer-body">{children}</div>{phone && <Foot />}</aside>;
};
const Row = ({ a }: { a: Assumption }) => {
  const { app, store, focus } = useUi(), s = app.settings, el = useRef<HTMLDivElement>(null), changed = a.number ? s[a.number.key] !== DEFAULTS[a.number.key] : a.special === 'weights' || a.special === 'partWeights' ? JSON.stringify(s[a.special]) !== JSON.stringify(DEFAULTS[a.special]) : false;
  useEffect(() => { if (focus === a.id) el.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [focus, a.id]);
  return (
    <div ref={el} className={`row-a${focus === a.id ? ' here' : ''}`}>
      {a.number ? <Fader label={a.label} value={s[a.number.key]} min={a.number.min} max={a.number.max} step={a.number.step} show={a.number.show} set={(v) => store.setNumber(a.number!.key, v)} /> : <p className="row-name">{a.label}</p>}{a.text && <p>{a.text}</p>}
      {a.special === 'weights' && WEIGHT_KEYS.map((k) => <Fader key={k} label={cap(WEIGHT_NAME[k])} value={s.weights[k]} min={0} max={100} step={1} show={num} set={(v) => store.setWeight(k, v)} />)}{a.special === 'partWeights' && PART_WEIGHT_KEYS.map((k) => <Fader key={k} label={cap(PART_WEIGHT_NAME[k])} value={s.partWeights[k]} min={0} max={100} step={1} show={num} set={(v) => store.setPartWeight(k, v)} />)}
      {a.special === 'siteCosts' && app.data.sites.map((x) => <Fader key={x.id} label={x.name} value={x.fixedCost} min={100000} max={1200000} step={10000} show={lakh} set={(v) => store.setSite(x.id, { fixedCost: v })} />)}
      {a.special === 'siteScores' && app.data.sites.map((x) => <div key={x.id} className="pair"><Fader label={`${x.name}, restocking`} value={x.replenishment} min={0} max={100} step={5} show={num} set={(v) => store.setSite(x.id, { replenishment: v })} /><Fader label={`${x.name}, building`} value={x.infrastructure} min={0} max={100} step={5} show={num} set={(v) => store.setSite(x.id, { infrastructure: v })} /></div>)}
      <p className="source">{SOURCE_LABEL[a.source]}{a.note ? `. ${a.note}` : ''}{a.link && <> <a href={a.link.href} target="_blank" rel="noreferrer">{a.link.label}</a></>} {changed && <Do run={() => store.restore((a.number?.key ?? a.special) as keyof Settings)}>Put it back</Do>}</p>
    </div>
  );
};
export const Assumed = () => <Drawer title="What we assumed"><p className="drawer-lead">Change anything here and the whole city follows.</p>{GROUPS.map((g) => <section key={g}><h3>{g}</h3>{ASSUMPTIONS.filter((a) => a.group === g).map((a) => <Row key={a.id} a={a} />)}</section>)}</Drawer>;
export const About = () => <Drawer title="How this was built">
  <p>It started as a case: where should ZF open its first dark store for truck parts, selling to other businesses? The questions, the story and the rules were written down first.</p><p>Then Claude, an AI tool, wrote the code and made the 3D models from that brief, looked at screenshots of its own work, and fixed what looked wrong.</p><p>The sums use the case’s own formulas. More than 130 automatic tests check them, including the ten worked examples from the brief.</p><p>The roads, lakes and place names are real, from OpenStreetMap. The buildings aren’t. The demand, prices, stock and orders are made up for the demo.</p><p>Everything runs in your browser. Nothing you type or drop here is sent anywhere.</p><p>One thing it can’t tell you is whether real demand looks like this. That takes a week of calls to workshops and fleets.</p>
</Drawer>;

type Line = [mark: string, words: string];
/** Each signal means one thing. Only what’s on screen now is listed. */
export const legendFor = (scene: string, per: number, warn: boolean): Line[] => {
  const light: Line = ['light', per === 1 ? 'One light: one part a business wants this month' : `One light: ${num(per)} parts businesses want this month`], out: Line[] = [];
  if (scene === 'parts') out.push(['shelf', 'Brighter shelf: needed more'], ['green', 'Green: the store, and anything you can touch']);
  else if (scene === 'orders') out.push(['light', 'Headlights: one order, first in line nearest the door'], ['broken', 'Broken outline: can’t be done as asked'], ['blink', 'Blinking: the vehicle is stuck']);
  else { out.push(light, ['steady', 'Steady: the store gets there in time'], ['wait', 'Breathing: still waiting'], ...(scene === 'demand' ? [['ring', 'Ring: a missed order won back'] as Line] : []), ['green', scene === 'where' ? 'Green: a store and its reach. Taller beam, higher score' : 'Green: the store and its reach'], ['block', 'Buildings: just for show']); }
  if (warn && scene !== 'parts' && scene !== 'orders') out.push(['diamond', 'Diamond: a simulated warning, never counted as demand']); return out;
};
export const Legend = ({ lines }: { lines: Line[] }) => <ul className="legend">{lines.map(([m, w]) => <li key={w}><i className={`mark ${m}`} /><span>{w}</span></li>)}</ul>;
