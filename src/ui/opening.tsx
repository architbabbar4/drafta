import { Do, useUi } from './bits';
import { Head } from './say';

/** How long each beat of the story stays, in milliseconds. About fifteen seconds in all. */
export const BEATS = [3700, 4900, 3100, 3300], TITLE = BEATS.length;
export const Opening = () => {
  const { beat, setBeat, go } = useUi();
  if (beat < 2) return <><Head lines={['5:20 am.', 'A truck dies on', 'Tumkur Road.']} /><p className={`answer late${beat > 0 ? ' here' : ''}`}>One relay valve has failed. At 7 the Peenya flyover closes to trucks until 11. The clock is running.</p></>;
  if (beat === 2) return <Head lines={['Where is', 'the part?']} />;
  if (beat === 3) return <Head lines={['Every light is', 'somebody who', 'needs a part.']} />;
  return <><h1 className="title"><span className="line">First</span> <span className="line">Light</span></h1><p className="answer">ZF wants to open its first dark store for truck parts in Bengaluru: a small warehouse that only delivers, fast. Where should it go, and what should be in it?</p>
    <p className="row start"><Do className="strong" run={() => go('where')}>Start with where</Do><Do run={() => setBeat(0)}>See the truck again</Do></p></>;
};
