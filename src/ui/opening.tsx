import { Do, useUi } from './bits';
import { Head, widens } from './say';

/** How long each beat of the story stays, in milliseconds. About fifteen seconds in all. */
export const BEATS = [3300, 5900, 2700, 3300], TITLE = BEATS.length;
export const Opening = () => {
  const { beat, setBeat } = useUi();
  if (beat < 2) return <><Head lines={['5:20 am.', 'A company truck', 'dies on Tumkur Road.']} /><p className={`answer late${beat > 0 ? ' here' : ''}`}>It belongs to a transport business, and its customer is waiting for the load. One relay valve has failed, and at 7 the Peenya flyover closes to trucks until 11.</p></>;
  if (beat === 2) return <Head lines={['Where is', 'the part?']} />;
  if (beat === 3) return <Head lines={['Every light is', 'a part a business', 'is waiting for.']} />;
  return <><h1 ref={widens(76, 44, 200, 180)} className="title"><span className="line">First</span> <span className="line">Light</span></h1><p className="answer">ZF sells truck parts to other businesses: fleets, workshops and parts shops. It wants a first dark store in Bengaluru, a small warehouse that only delivers. Where should it go, and what should be in it?</p>
    <p className="row"><Do run={() => setBeat(0)}>See the truck again</Do></p></>;
};
