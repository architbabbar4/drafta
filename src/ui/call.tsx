import { useState } from 'react';
import { list, num, num1, percent, safetyMargin, type Model } from '@first-light/core';
import { Choice, Do, N, useFlips, useUi } from './bits';
import { AreaWords, cap, Facts, many, money, nameOf, nth, within, word } from './say';

const outOfTen = (p: number) => (p % 10 === 0 && p < 100 ? `${word(p / 10)} out of ten orders arrive` : p === 100 ? 'every order arrives' : `${p}% of orders arrive`);
export const openingLine = (m: Model) => { const o = m.winnerOpening; return o.length ? <>Open with {word(o.length)} parts, {many(o[0]!.name)} first: <N r={`site.opening:${m.winner!.id}`}>{num(o.reduce((t, p) => t + p.openWith, 0))}</N> pieces in all.</> : <>Nothing in reach has been asked for yet, so there’s no opening list.</>; };

/** The recommendation, as a letter somebody could forward. Every figure is worked out from the data as it is now. */
export const Letter = ({ plain }: { plain?: boolean }) => {
  const { app, go, setPick, warnings, setWarnings, store } = useUi(), m = app.model, s = m.settings, w = m.winner, r = m.runnerUp, flips = useFlips(app), [shelf, setShelf] = useState(false), safe = safetyMargin(m);
  if (!w) return <div className="letter"><p className="answer">{m.noAnswer === 'no-sites' ? 'There’s no site to recommend. Drop a store on the map first.' : 'With no business asking for parts, the honest answer is: don’t open anything yet.'}</p><p className="row"><Do run={() => store.reset()}>Start again with the demo</Do><Do run={() => go('yours')}>Go to Your data</Do></p></div>;
  const gap = r ? w.score - r.score : 0;
  return (
    <div className="letter">
      <p className="hello">To whoever signs the lease,</p>
      <h1 className="verdict">{w.paysBack ? <>Open the first store in {w.name}.</> : <>If you must open one, make it {w.name}.</>}</h1>
      <p>{w.served.length ? <>It gets <N r={`site.units:${w.id}`}>{num(w.units)}</N> parts a month to fleets, workshops and parts shops {within(s)}, in {list(w.served.map((id) => nameOf(m, id)))}. That’s about <N r={`site.orders:${w.id}`}>{num(w.orders)}</N> orders. </> : <>It can’t reach any business {within(s)}. It only wins on cost and location. </>}
        {w.breakEven === null ? <>But each order costs more than it earns, so <N r={`site.breakeven:${w.id}`}>no number of orders</N> pays the rent.</> : w.paysBack ? <>It pays for itself at <N r={`site.breakeven:${w.id}`}>{num(w.breakEven)}</N>, and at this pace leaves <N r={`site.contribution:${w.id}`}>{money(w.contribution)}</N> a month.</> : <>It needs <N r={`site.breakeven:${w.id}`}>{num(w.breakEven)}</N> to pay for itself, so at these numbers it loses <N r={`site.contribution:${w.id}`}>{money(-w.contribution)}</N> a month.</>}</p>
      <p>{openingLine(m)} {m.winnerOpening.length > 0 && <Do run={() => setShelf(!shelf)}>{shelf ? 'Hide the list' : 'See the list'}</Do>}</p>{shelf && <ol className="shelf-list">{m.winnerOpening.map((p) => <li key={p.sku}><span>{p.name}</span><b>{num(p.openWith)}</b></li>)}</ol>}
      <p>Try it for <Choice id="pilotWeeks">{word(s.pilotWeeks)} weeks</Choice>. Carry on if <Choice id="pilotOnTime">{outOfTen(s.pilotOnTime)}</Choice> {within(s)}{w.breakEven !== null ? <>, fewer than <Choice id="pilotStockout">{percent(s.pilotStockout / 100)}</Choice> are lost to empty shelves, and orders run at <N r={`site.breakeven:${w.id}`}>{num(w.breakEven)}</N> a month or better</> : <> and fewer than <Choice id="pilotStockout">{percent(s.pilotStockout / 100)}</Choice> are lost to empty shelves</>}.</p>
      <p>{r ? <>{r.name} came second{gap < 3 ? ', and it’s close' : ''}. {gap < 3 ? 'Visit both before you sign.' : 'Look there next.'}</> : 'It was the only site we looked at, so there’s nothing to compare it with yet.'}</p>
      {(flips[0] || safe !== null) && <p className="change"><N r="flip">What would change this</N>: {flips[0] ? flips[0].sentence : 'No single nudge we tried hands it to another site.'} {safe !== null && <>And if orders fell <N r={`site.safety:${w.id}`}>{percent(safe)}</N>, it would stop paying for itself.</>}</p>}
      <Facts rows={[['Site', <>{w.name}, <N r={`site.score:${w.id}`}>{num1(w.score)}</N> out of 100</>], ['Runner-up', r ? <>{r.name}, <N r={`site.score:${r.id}`}>{num1(r.score)}</N></> : 'None yet'], ['Orders a month', <N r={`site.orders:${w.id}`}>{num(w.orders)}</N>], ['Breaks even at', <N r={`site.breakeven:${w.id}`}>{w.breakEven === null ? 'Can’t be reached' : num(w.breakEven)}</N>], [w.contribution < 0 ? 'Loses a month' : 'Leaves a month', <N r={`site.contribution:${w.id}`}>{money(Math.abs(w.contribution))}</N>], ['Monthly cost', <N r={`site.cost:${w.id}`}>{money(w.fixedCost)}</N>]]} />
      <p className="later"><b>And later:</b> ZF already has tools that watch trucks on the road. If they told the store a part was failing, it could be on the shelf before anyone calls. That’s our reading of where this is heading, not something ZF has said. {!plain && <Do on={warnings} run={() => setWarnings(!warnings)}>{warnings ? 'Hide the simulated warnings' : 'Show what that could look like (simulated)'}</Do>}</p>
      {m.chosen && m.chosen.id !== w.id && <p className="aside">You were looking at {m.chosen.name}, which came {nth(m.chosen.rank)}. This letter goes by the numbers. <Do run={() => { store.selectSite(null); setPick(null); }}>Show {w.name} on the map</Do></p>}
    </div>
  );
};
export const Call = () => { const { pick, app } = useUi(), a = pick?.kind === 'area' ? app.model.areas.find((x) => x.id === pick.id) : null; return a ? <AreaWords a={a} /> : <Letter />; };
export { cap };
