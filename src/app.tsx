import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { browserStorage, contextOf, createStore, num, parseFile, plural, toMap, type AppState } from '@first-light/core';
import { useStore } from '@first-light/core/react';
import { SCENES, TALL, World, type Hit, type SceneId } from './world/world';
import { UiContext, Do, Foot, type Notice, type Panel, type Pick, type Ui } from './ui/bits';
import { AreaWords, Ask, Catalogue, Desk, SAY, setGlow, SiteWords, Week } from './ui/say';
import { Call } from './ui/call'; import { Tools, YoursWords } from './ui/yours'; import { About, Assumed, Legend, legendFor } from './ui/drawers'; import { PlainList } from './ui/list'; import { Opened } from './ui/opened'; import { Dial, STATION } from './ui/dial'; import { BEATS, Opening, TITLE } from './ui/opening'; import { Tags } from './ui/tags';
import { click, setSound } from './sound';

export const store = createStore('first-light-a', browserStorage());
type Spot = { x: number; z: number };
const useMedia = (q: string) => useSyncExternalStore(useCallback((f) => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]), () => matchMedia(q).matches);
const inHash = (): SceneId | null => { const h = location.hash.slice(1) as SceneId; return SCENES.includes(h) ? h : null; };
const NEXT: Record<SceneId, [SceneId, string]> = { opening: ['where', 'where to open'], where: ['parts', 'what goes on the shelf'], parts: ['demand', 'how much they need'], demand: ['orders', 'who goes first'], orders: ['call', 'the call'], call: ['yours', 'try your own data'], yours: ['where', 'where, with your numbers'] };

export const App = () => {
  const app = useStore(store), m = app.model, phone = useMedia(TALL), still = useMedia('(prefers-reduced-motion: reduce)');
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null), floor = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), [wires, setWires] = useState<SVGSVGElement | null>(null), [world, setWorld] = useState<World | null>(null), [ready, setReady] = useState(false), [lost, setLost] = useState<string | null>(null);
  const [scene, setScene] = useState<SceneId>(() => inHash() ?? 'opening'), [beat, setBeat] = useState(0), [pick, setPickRaw] = useState<Pick>(null), [hover, setHover] = useState<string | null>(null), [panel, setPanel] = useState<Panel>(null), [focus, setFocus] = useState<string | null>(null), [opened, setOpened] = useState<Ui['opened']>(null);
  const [hour, setHour] = useState<number | null>(null), [sku, setSku] = useState<string | null>(null), [warnings, setWarnings] = useState(false), [tool, setTool] = useState<Ui['tool']>(null), [dropUnits, setDropUnits] = useState(500), [dark, setDark] = useState(true), [notice, setNotice] = useState<Notice | null>(null), [fresh, setFresh] = useState<string | null>(null), [parts, setParts] = useState(false), [dragging, setDragging] = useState(false), [sound, setSoundOn] = useState(false);
  /** Where the last change happened on the map. Lights spread out from here. */
  const from = useRef<Spot | null>(null), here = (): Spot | null => from.current ?? (m.chosen ? { x: m.chosen.x, z: m.chosen.z } : { x: 0, z: 0 });

  const go = useCallback((s: SceneId) => { setOpened(null); setPickRaw(null); setHover(null); setTool(null); setHour(null); setSku(null); setParts(false); setNotice(null); if (s === 'opening') setBeat(TITLE); setScene(s); click(1.2); }, []);
  const setPick = useCallback((p: Pick) => { setOpened(null); setPickRaw(p); if (p?.kind !== 'part' && p?.kind !== 'order') return; click(0.6); }, []);
  const openPanel = useCallback((p: Panel, f?: string) => { setOpened(null); setFocus(f ?? null); setPanel(p); }, []);
  const readFile = useCallback((file: File) => {
    setScene('yours'); const bad = (title: string, lines?: string[], action?: Notice['action']) => setNotice({ tone: 'bad', title, lines, action });
    if (file.size > 12e6) { bad(`${file.name} is over 12 MB, which is more than this page can read. Nothing changed.`); return; }
    file.text().then((text) => {
      const r = parseFile(text, contextOf(store.get().data)); if (!r.ok) { bad(`We couldn’t use ${file.name}. Nothing changed.`, [r.reason]); return; }
      const use = () => { from.current = null; store.replace(r.kind, r.rows as never); setNotice({ tone: 'good', title: `${r.kind}.csv is in: ${plural(r.rows.length, 'row')}.`, lines: r.notes?.length ? r.notes.slice(0, 4) : undefined, action: { label: 'Undo', run: () => { store.undo(); setNotice(null); } } }); setPickRaw(null); };
      if (!r.errors.length) { use(); return; }
      const more = r.errors.length - 6, shown = r.errors.slice(0, 6).map((e) => `Row ${e.row}: ${e.reason}`); bad(`${num(r.errors.length)} of ${plural(r.total, 'row')} in ${file.name} ${r.errors.length === 1 ? 'needs' : 'need'} fixing. Nothing changed yet.`, more > 0 ? [...shown, `And ${num(more)} more.`] : shown, r.rows.length ? { label: r.rows.length === 1 ? 'Use the one good row' : `Use the ${num(r.rows.length)} good rows`, run: use } : undefined);
    }).catch(() => bad(`We couldn’t open ${file.name}. Nothing changed.`));
  }, []);

  /* ---------- the world ---------- */
  useEffect(() => {
    let w: World; try { w = new World(canvas.current!); } catch { setLost('This browser can’t show the 3D city, so here’s everything it would have told you.'); document.getElementById('first')?.remove(); return; }
    if (import.meta.env.DEV || location.search.includes('look')) Object.assign(window, { __world: w, __store: store });
    w.still = still; w.setApp(store.get(), null); w.current = scene; w.labels.avoid = () => [...(stage.current?.querySelectorAll('.words .line, .words > :not(.head):not(.title), .keep, .drawer') ?? [])].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
    canvas.current!.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setLost('The 3D city stopped, which can happen when a computer is busy. Reload the page to bring it back. Until then, here’s everything it was showing.'); });
    w.onGlow = setGlow; setWorld(w);
    w.load(() => { // the lamps on the plain page and the lamps in the 3D scene blink together, so nobody sees the swap
      const first = document.getElementById('first'), beatNow = first?.getAnimations?.({ subtree: true })[0]?.currentTime; if (typeof beatNow === 'number') w.time = beatNow / 1000; first?.classList.add('gone'); setTimeout(() => first?.remove(), 900); setReady(true);
    }, () => {}).catch(() => { document.getElementById('first')?.remove(); setLost('Part of the 3D city didn’t load. Check your connection and reload. Until then, here’s everything it would have told you.'); });
  }, []);
  useLayoutEffect(() => { document.getElementById('first-words')?.remove(); const f = floor.current; if (!f) return; const tell = () => stage.current?.style.setProperty('--floor', `${f.offsetHeight}px`); tell(); const o = new ResizeObserver(tell); o.observe(f); return () => o.disconnect(); }, []);
  // Every scene, and everything you pick, starts at its headline. On a phone the words share one scrolling sheet.
  useLayoutEffect(() => { sheet.current?.scrollTo(0, 0); }, [scene, pick?.kind, pick?.id]);
  useEffect(() => { if (world) world.still = still; }, [world, still]);
  useEffect(() => { world?.setApp(app, here()); from.current = null; }, [world, app]);
  useEffect(() => { if (world && ready) world.go(scene, scene === 'opening' ? 1.1 : 1.7); if (inHash() !== scene && !(scene === 'opening' && !location.hash)) history.replaceState(null, '', scene === 'opening' ? location.pathname + location.search : `#${scene}`); }, [world, ready, scene]);
  useEffect(() => { const h = () => { const s = inHash(); if (s) go(s); }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, [go]);
  useEffect(() => { if (!world || scene !== 'opening') return; world.setAct(beat < 2 ? 0 : beat === 2 ? 1 : 2, beat < 2 ? 1.6 : beat === 2 ? 0.95 : 0.8); }, [world, ready, scene, beat]);
  // The story keeps its own clock. It waits while the page is in a background tab or a panel is open, so nobody misses it.
  const clock = useRef({ beat: -1, ms: 0 }), bar = useRef<HTMLDivElement>(null), left = useRef<HTMLElement>(null);
  useEffect(() => {
    if (scene !== 'opening' || beat >= TITLE) { clock.current = { beat: -1, ms: 0 }; return; } if (clock.current.beat !== beat) clock.current = { beat, ms: 0 };
    const before = BEATS.slice(0, beat).reduce((a, b) => a + b, 0), all = BEATS.reduce((a, b) => a + b, 0); let last = 0, id = 0, said = -1;
    const tell = () => { const at = Math.min(all, before + clock.current.ms), s = Math.max(1, Math.ceil((all - at) / 1000)); bar.current?.style.setProperty('--done', (at / all).toFixed(4)); if (s !== said) { said = s; if (left.current) left.current.innerHTML = `${s} s<span> left</span>`; bar.current?.setAttribute('aria-valuenow', String(Math.round((at / all) * 100))); bar.current?.setAttribute('aria-valuetext', `${s} seconds left`); } };
    const tick = (now: number) => { if (last) clock.current.ms += Math.min(250, now - last); last = now; tell(); if (clock.current.ms >= BEATS[beat]!) setBeat(beat + 1); else id = requestAnimationFrame(tick); };
    tell(); if (ready && !panel) id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id);
  }, [ready, scene, beat, panel]);
  const power = scene === 'opening' ? (beat >= 3 ? 1 : 0) : scene === 'yours' && dark ? 0 : 1, was = useRef(-1);
  useEffect(() => { if (!world || !ready) return; const truck = { x: world.stopped.x, z: world.stopped.z }, start = was.current < 0 && scene !== 'opening'; world.setView({ power, hour, sku, lifted: scene === 'demand' }, scene === 'opening' ? truck : was.current !== power ? here() : null, scene === 'opening' ? 10.5 : start ? 20 : power ? 13 : 24); if (was.current >= 0 && was.current !== power) click(1.5); was.current = power; }, [world, ready, power, hour, sku, scene]);
  useEffect(() => { if (world) { world.warnOn = warnings && scene !== 'parts' && scene !== 'orders' && scene !== 'opening'; } }, [world, warnings, scene]);
  useEffect(() => { world?.makeRoom(panel === 'assumed' || panel === 'about' ? 1 : scene === 'demand' && parts ? 0.45 : 0); }, [world, panel, parts, scene]);
  useEffect(() => { if (!world?.ready) return; world.shop.held = pick?.kind === 'part' ? pick.id : null; world.queue.chosen = pick?.kind === 'order' ? pick.id : null; world.follow(world.queue.chosen); }, [world, ready, pick, scene, app.model.orders]);
  useEffect(() => { if (!world?.ready) return; world.shop.hover = world.queue.hover = hover; world.canvas.style.cursor = hover || tool ? 'pointer' : ''; }, [world, ready, hover, tool]);
  // The city is only ever empty while you're in Your data.
  useEffect(() => { if (scene !== 'yours' && !app.data.demand.length) store.refill(); }, [scene, app.data.demand]);
  // Any change to the numbers brings the city back.
  const seen = useRef<Pick2>({ data: app.data, settings: app.settings }); useEffect(() => { if (seen.current.data !== app.data || seen.current.settings !== app.settings) { seen.current = { data: app.data, settings: app.settings }; setDark(false); click(0.35); } }, [app.data, app.settings]);
  useEffect(() => { if (pick?.kind === 'order' && !m.orders.some((o) => o.id === pick.id)) setPickRaw(null); if (pick?.kind === 'area' && !m.areas.some((a) => a.id === pick.id)) setPickRaw(null); if (pick?.kind === 'site' && !m.sites.some((x) => x.id === pick.id)) setPickRaw(null); if (pick?.kind === 'part' && !m.parts.some((p) => p.sku === pick.id)) setPickRaw(null); if (sku && !m.parts.some((p) => p.sku === sku)) setSku(null); }, [m, pick, sku]);
  useEffect(() => { const f = () => store.flush(); addEventListener('pagehide', f); return () => removeEventListener('pagehide', f); }, []);

  /* ---------- hands ---------- */
  // Handles give a small shake now and then until one has been used in that scene.
  const [used, setUsed] = useState<string[]>([]), room = panel === 'assumed' ? 'panel' : scene; useEffect(() => { const f = () => setUsed((u) => (u.includes(room) ? u : [...u, room])); addEventListener('slid', f); return () => removeEventListener('slid', f); }, [room]);
  const nudge = useCallback((d: 1 | -1) => { if (scene === 'opening') { if (d > 0) { if (beat < TITLE) setBeat(TITLE); else go('where'); } return; } const n = SCENES[SCENES.indexOf(scene) + d]; if (n) go(n); }, [scene, beat, go]);
  /** One press, one step. The second half of a double click would otherwise land on whatever button came next. */
  const pressed = useRef(0), once = (f: () => void) => () => { const now = performance.now(); if (now - pressed.current < 450) return; pressed.current = now; f(); };
  const hit = useCallback((h: Hit) => {
    if (!h.tap) { setHover(h.order ?? h.part ?? h.site ?? h.area); return; } if (scene === 'opening') { if (beat < TITLE) setBeat(beat + 1); return; } if (panel && phone) { setPanel(null); return; } setOpened(null);
    if (scene === 'yours' && tool && h.at) { const p = toMap(h.at); from.current = p; const ok = tool === 'store' ? store.addSite(h.at) : store.addDemand(h.at, dropUnits); if (!ok) { from.current = null; setNotice({ tone: 'bad', title: 'That spot is off the map. Tap a little closer to the city.' }); } else { setNotice(null); setTool(null); setPickRaw(null); } return; }
    if (h.order) setPick({ kind: 'order', id: h.order }); else if (h.part) setPick(pick?.id === h.part ? null : { kind: 'part', id: h.part }); else if (h.site) { const same = pick?.kind === 'site' && pick.id === h.site; store.selectSite(same || h.site === m.winner?.id ? null : h.site); setPick(same ? null : { kind: 'site', id: h.site }); } else if (h.area) setPick({ kind: 'area', id: h.area }); else setPick(null);
  }, [scene, beat, panel, phone, tool, dropUnits, pick, m, setPick]);
  useEffect(() => { if (world) { world.onPick = hit; world.onNudge = nudge; } }, [world, hit, nudge]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return; const t = e.target as HTMLElement, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
      if (e.key === 'Escape') { if (opened) setOpened(null); else if (panel) setPanel(null); else if (tool) setTool(null); else if (pick) { setPick(null); if (pick.kind === 'site') store.selectSite(null); } else if (scene === 'opening' && beat < TITLE) setBeat(TITLE); return; }
      if (typing || panel === 'list') return; const n = Number(e.key);
      if (n >= 1 && n <= SCENES.length) go(SCENES[n - 1]!); else if (e.shiftKey && /^Arrow/.test(e.key) && world) world.rig.orbit(e.key === 'ArrowLeft' ? -0.18 : e.key === 'ArrowRight' ? 0.18 : 0, e.key === 'ArrowUp' ? 0.12 : e.key === 'ArrowDown' ? -0.12 : 0);
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') nudge(1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') nudge(-1); else if (e.key === '+' || e.key === '=') world?.zoom(-0.35); else if (e.key === '-') world?.zoom(0.35); else if (e.key === '0') world?.recentre();
      else if (e.key === 'a') openPanel(panel === 'assumed' ? null : 'assumed'); else if (e.key === 'l') openPanel('list'); else if (e.key === ' ' && scene === 'opening' && beat < TITLE && t.tagName !== 'BUTTON') setBeat(TITLE); else return; e.preventDefault();
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [opened, panel, tool, pick, scene, beat, world, go, nudge, openPanel, setPick]);
  useEffect(() => {
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files'), over = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setDragging(true); } }, off = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); }, drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); setDragging(false); setPanel(null); const f = e.dataTransfer!.files; if (f.length > 1) setNotice({ tone: 'bad', title: 'One file at a time, please. Nothing changed.' }); if (f.length === 1) readFile(f[0]!); else setScene('yours'); };
    addEventListener('dragover', over); addEventListener('dragleave', off); addEventListener('drop', drop); return () => { removeEventListener('dragover', over); removeEventListener('dragleave', off); removeEventListener('drop', drop); };
  }, [readFile]);

  const ui: Ui = { store, app, world: ready ? world : null, wires, phone, still, scene, go, beat, setBeat, pick, setPick, hover, panel, openPanel, focus, opened, open: (ref, el) => setOpened({ ref, el }), close: () => setOpened(null), hour, setHour, sku, setSku, warnings, setWarnings, parts, setParts, tool, setTool, dropUnits, setDropUnits, dark, setDark, notice, setNotice, fresh, setFresh, readFile };
  const area = pick?.kind === 'area' && scene !== 'parts' && scene !== 'orders' && !(scene === 'yours' && dark) ? m.areas.find((a) => a.id === pick.id) : undefined, site = pick?.kind === 'site' && (scene === 'where' || (scene === 'yours' && !dark)) ? m.sites.find((x) => x.id === pick.id) : undefined, story = scene === 'opening' && beat < TITLE, next = NEXT[scene];
  const Say = scene === 'opening' ? Opening : scene === 'call' ? Call : scene === 'yours' ? YoursWords : SAY[scene];
  const legend = useMemo(() => legendFor(scene, world?.lights?.unitsPerLight ?? 1, warnings), [scene, world, warnings, app.data, ready]);
  if (lost) return <UiContext.Provider value={ui}><PlainList why={lost} />{panel === 'assumed' && <Assumed />}<Opened /></UiContext.Provider>;
  return (
    <UiContext.Provider value={ui}>
      <div ref={stage} className={`stage in-${scene}${phone ? ' tall' : ''}${story ? ' story' : ''}${panel ? ' aside-open' : ''}${dark && scene === 'yours' ? ' off' : ''}${used.includes(room) ? '' : ' hint'}`}>
        <canvas ref={canvas} aria-label="Bengaluru at night. The same facts are in the plain list." role="img" />
        <div className="shade" aria-hidden="true" /><svg className="wires" ref={setWires} aria-hidden="true" /><Tags />
        <header className="top"><button type="button" className="mark keep" onClick={() => go('opening')} title="Back to the start">First Light</button><nav className="keep" aria-label="Extras"><Do on={panel === 'assumed'} run={() => openPanel(panel === 'assumed' ? null : 'assumed')}>What we assumed</Do><Do on={panel === 'list'} run={() => openPanel('list')}>{phone ? 'List' : 'Plain list'}</Do>{!phone && <Do on={panel === 'about'} run={() => openPanel(panel === 'about' ? null : 'about')}>How this was built</Do>}<Do on={sound} run={() => { setSound(!sound); setSoundOn(!sound); }}>{sound ? 'Sound on' : 'Sound off'}</Do></nav></header>
        <div className="sheet" ref={sheet}>
          <main className="words" key={`${scene}-${scene === 'opening' ? Math.max(1, beat) : ''}-${pick?.kind ?? ''}-${pick?.id ?? ''}-${scene === 'yours' ? dark : ''}`}>
            {area ? <AreaWords a={area} /> : site ? <SiteWords x={site} /> : <Say />}{scene === 'yours' && !area && !site && <Tools />}
          </main>
          {scene === 'where' && !m.noAnswer && <aside className="extra keep strip x-desk"><Desk /></aside>}
          {scene === 'demand' && <>{parts && <aside className="extra keep x-catalogue"><Catalogue /></aside>}<aside className="extra keep strip x-week"><Week /></aside></>}
          {scene === 'orders' && <aside className="extra keep strip x-ask"><Ask /></aside>}
          {scene === 'yours' && <aside className="extra keep strip x-desk"><Desk /></aside>}
          {phone && !story && scene !== 'opening' && <><Legend lines={legend} /><p className="row small"><Do run={() => openPanel('about')}>How this was built</Do></p></>}
        </div>
                <div className="onward keep">
          {story ? <div ref={bar} className="playing" role="progressbar" aria-label="The story is playing" aria-valuemin={0} aria-valuemax={100}><span>Let the story play</span><b ref={left} /></div>
            : <button type="button" className="next" onClick={once(() => go(next[0]))}><b>{scene === 'opening' ? 'Start' : 'Next'}</b><span>{next[1]}</span></button>}
          {story ? <><button type="button" className="back again" aria-label="Restart the story" onClick={once(() => { clock.current = { beat: 0, ms: 0 }; setBeat(0); })}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.2 6.6A7 7 0 1 1 3 10" /><path d="M3.6 2.6v4.4H8" /></svg><span>Restart</span></button><button type="button" className="back" onClick={once(() => setBeat(TITLE))}>Skip</button></> : scene === 'opening' ? <button type="button" className="back" onClick={once(() => setBeat(0))}>Replay</button> : <button type="button" className="back" onClick={once(() => go(SCENES[SCENES.indexOf(scene) - 1]!))}>Back</button>}
        </div>
        {!phone && !story && scene !== 'opening' && scene !== 'parts' && scene !== 'orders' && !parts && <div className="zoom keep" role="group" aria-label="Move the camera"><button type="button" aria-label="Closer" onClick={() => world?.zoom(-0.4)}>+</button><button type="button" aria-label="Further away" onClick={() => world?.zoom(0.4)}>−</button><button type="button" className="wide" onClick={() => world?.recentre()}>Recentre</button></div>}
        <div className="floor" ref={floor}>{!phone && !story && scene !== 'opening' && <aside className="legend-box keep" aria-label="What the lights mean"><Legend lines={legend} /></aside>}<div className="keep dial-box"><Dial /></div>
        <Foot /></div>
        {panel === 'assumed' && <Assumed />}{panel === 'about' && <About />}{panel === 'list' && <PlainList />}<Opened />
        {dragging && <div className="drop" role="status"><p>Let go, and the city follows.</p></div>}<p className="sr" role="status">{STATION[scene]}</p>
      </div>
    </UiContext.Provider>
  );
};
type Pick2 = { data: AppState['data']; settings: AppState['settings'] };
