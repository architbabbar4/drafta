import { useRef } from 'react';
import { COLUMNS, DEFAULTS, lakh, mins, num, num1, percent, rupees, SAMPLE_FILES, WEIGHT_KEYS, type FileKind } from '@first-light/core';
import { Do, Fader, N, useUi } from './bits';
import { AreaWords, Head, within } from './say';

export const YoursWords = () => {
  const { app, dark, setDark, pick } = useUi(), m = app.model, w = m.winner, a = pick?.kind === 'area' ? m.areas.find((x) => x.id === pick.id) : null; if (a && !dark) return <AreaWords a={a} />;
  if (dark) return <><Head small lines={['Your turn.', 'The city is off.']} /><p className="answer">Drop in a file, move a slider or tap the map, and it comes back on with your numbers. <Do run={() => setDark(false)}>Just switch it back on</Do></p></>;
  return <><Head small lines={app.touched ? ['Your city,', 'your numbers.'] : ['Your turn.', 'Change anything.']} /><p className="answer">{!w ? (m.noAnswer === 'no-sites' ? 'No stores on the map yet. Drop one to see how it does.' : 'The map is empty. Drop some demand and watch. If you leave it empty, the demo comes back.') : <><b>{w.name}</b> {app.touched ? 'comes out on top' : 'is on top'} with <N r={`site.score:${w.id}`}>{num1(w.score)}</N>. It gets <N r={`site.units:${w.id}`}>{num(w.units)}</N> parts a month there {within(m.settings)}.</>}</p>{m.noAnswer !== 'no-demand' && <p className="aside">Every scene now uses these numbers.</p>}</>;
};
const save = (name: string, text: string) => { const u = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
const KINDS: FileKind[] = ['demand', 'parts', 'orders', 'sites'];
export const Tools = () => {
  const { app, store, tool, setTool, dropUnits, setDropUnits, readFile, notice, setNotice, setPick } = useUi(), s = app.settings, file = useRef<HTMLInputElement>(null), c = app.model.chosen, last = app.past.at(-1), dropped = app.data.sites.filter((x) => x.dropped);
  return (
    <div className="tools">
      <section><h2>Drop a file</h2><p>Drop a CSV anywhere on this page, or <Do run={() => file.current?.click()}>choose one</Do>.<input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ''; }} /></p><p className="small">Samples to start from: {KINDS.map((k, i) => <span key={k}>{i ? ', ' : ''}<Do title={COLUMNS[k].join(', ')} run={() => save(`${k}.csv`, SAMPLE_FILES[k])}>{k}.csv</Do></span>)}</p>
        {notice && <div className={`notice ${notice.tone}`} role="status"><p><b>{notice.title}</b></p>{notice.lines && <ul>{notice.lines.map((l) => <li key={l}>{l}</li>)}</ul>}<p className="row">{notice.action && <Do run={notice.action.run}>{notice.action.label}</Do>}<Do run={() => setNotice(null)}>OK</Do></p></div>}</section>
      <section><h2>Tap the map</h2><p className="row"><Do on={tool === 'store'} run={() => setTool(tool === 'store' ? null : 'store')}>Drop a store</Do><Do on={tool === 'demand'} run={() => setTool(tool === 'demand' ? null : 'demand')}>Drop demand</Do><label className="mini"><select aria-label="How many parts a month" value={dropUnits} onChange={(e) => setDropUnits(Number(e.target.value))}>{[50, 200, 500, 1500].map((n) => <option key={n} value={n}>{num(n)}</option>)}</select> parts a month</label></p>{tool && <p className="small" role="status">Now tap the map where it should go.</p>}{dropped.length > 0 && <p className="small">Yours: {dropped.map((x, i) => <span key={x.id}>{i ? ', ' : ''}{x.name} (<Do aria-label={`Remove ${x.name}`} run={() => store.removeSite(x.id)}>remove</Do>)</span>)}</p>}</section>
      <section><h2>Move a slider</h2><div className="sliders">
        <Fader label="Delivery promise" value={s.promise} min={20} max={180} step={5} show={mins} set={(v) => store.setNumber('promise', v)} /><Fader label="Picking time" value={s.picking} min={0} max={60} step={1} show={mins} set={(v) => store.setNumber('picking', v)} /><Fader label="Rider speed" value={s.speed} min={6} max={60} step={1} show={(v) => `${num(v)} km/h`} set={(v) => store.setNumber('speed', v)} />
        <Fader label="Demand growth" value={s.growth} min={-50} max={100} step={5} show={(v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`} set={(v) => store.setNumber('growth', v)} /><Fader label="Missed orders won back" value={s.recovery} min={0} max={100} step={5} show={(v) => percent(v / 100)} set={(v) => store.setNumber('recovery', v)} />
        {c && <Fader label={`Monthly cost, ${c.name}`} value={c.fixedCost} min={100000} max={1200000} step={10000} show={lakh} set={(v) => store.setSite(c.id, { fixedCost: v })} />}<Fader label="Average order" value={s.orderValue} min={500} max={15000} step={100} show={rupees} set={(v) => store.setNumber('orderValue', v)} /><Fader label="Margin" value={s.margin} min={1} max={70} step={1} show={(v) => percent(v / 100)} set={(v) => store.setNumber('margin', v)} /></div></section>
      <section className="row ends">{last && <Do run={() => { store.undo(); setPick(null); }}>Undo {last.label.startsWith('weight') ? 'the last weight' : last.label in s ? 'the last slider' : last.label}</Do>}<Do run={() => { store.clearDemand(); }}>Empty the map</Do><Do run={() => { store.reset(); setNotice(null); setPick(null); }}>Start again with the demo</Do></section>
      {app.saving === 'too-big' && <p className="small">Your file is too big for this browser to remember, so it will be gone after a refresh.</p>}
    </div>
  );
};
export { DEFAULTS, WEIGHT_KEYS };
