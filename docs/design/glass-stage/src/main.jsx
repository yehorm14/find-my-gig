import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Dialog } from '@base-ui/react/dialog'
import { DotsThreeVertical, BookmarkSimple, X, Star, CaretDown } from '@phosphor-icons/react'
import './style.css'
import data from './data.json'
import { Glass, navMap, bendsPage } from './glass.js'
import { COLORS, ORDER, ART, paint, still } from './stage.js'

const INST = ORDER
const PLAYER = { 'Keys/Synth': 'keys player', Bass: 'bassist', Vocals: 'singer', Drums: 'drummer', Guitar: 'guitarist' }
const short = i => (i === 'Keys/Synth' ? 'Keys' : i)
const TODAY = '2026-12-27'
const cityOf = g => g.loc.split(', ').at(-1)
const daysTo = d => Math.round((Date.parse(d) - Date.parse(TODAY)) / 864e5)
const when = d => { const n = daysTo(d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== '2026' && d.slice(0, 4) !== '2027' ? { year: 'numeric' } : {}) }) }
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
const App_ = createContext()
const useApp = () => useContext(App_)

/* ---------- the stage, and the glass that picks an instrument ---------- */
const OPTIONS = ['All', ...INST]
function Stage({ value, onChange, counts, children }) {
  const root = useRef(), canvas = useRef(), track = useRef(), node = useRef(), down = useRef(null), glass = useRef(null)
  const index = OPTIONS.indexOf(value)
  useLayoutEffect(() => {
    const g = glass.current = new Glass(root.current, canvas.current, { tint: .06, colors: COLORS, art: ART, paint, top: w => (w < 760 ? 62 : 96) })
    g.bind({ track: track.current, node: node.current, axis: 'x', index, count: OPTIONS.length })
    return () => g.destroy()
  }, [])
  useLayoutEffect(() => { const g = glass.current; if (g.slide.index !== index) { g.slide.index = index; if (!g.drag) g.place() } }, [index])
  const pick = i => i != null && i >= 0 && i < OPTIONS.length && OPTIONS[i] !== value && onChange(OPTIONS[i])
  const drop = () => { if (glass.current.drag) pick(glass.current.drop()) }
  const spot = e => { const r = root.current.getBoundingClientRect(); return glass.current.hit(e.clientX - r.left, e.clientY - r.top) }
  return <div ref={root} className="stage" data-picked={index > 0 || undefined}
    onKeyDownCapture={e => { e.currentTarget.dataset.keys = "" }} onKeyUpCapture={e => { e.currentTarget.dataset.keys = "" }} onPointerDownCapture={e => { delete e.currentTarget.dataset.keys }}>
    <canvas ref={canvas} aria-hidden="true" />
    <div className="wall"
      onPointerDown={e => { down.current = [e.clientX, e.clientY] }}
      onPointerMove={e => { if (e.pointerType === 'mouse') e.currentTarget.style.cursor = spot(e) >= 0 ? 'pointer' : '' }}
      onPointerCancel={() => { down.current = null }}
      onPointerUp={e => { // tap an instrument, or swipe the stage to the next one
        if (!down.current) return
        const dx = e.clientX - down.current[0]; down.current = null
        if (Math.abs(dx) > 36) pick(index + (dx < 0 ? 1 : -1)); else if (Math.abs(dx) < 10) pick(spot(e) + 1 || null)
        requestAnimationFrame(() => track.current?.querySelector('input:checked')?.focus({ preventScroll: true }))
      }}>{children}</div>
    <div ref={track} role="radiogroup" aria-label="Your instrument" className="slide">
      {OPTIONS.map((o, i) => <label key={o} data-row style={{ '--grow': i ? Math.max(ART[i - 1].vb[2], 190) : 330 }}>
        <input type="radio" name="Instrument" checked={o === value} onChange={() => onChange(o)} aria-label={`${o === 'All' ? 'All instruments' : o}, ${plural(counts[o], 'gig')}`} />
        {i > 0 && <img src={still(i - 1)} alt="" />}
        <span className="tag"><span data-word>{short(o)}</span><span data-word data-alpha=".7" className="num">{counts[o]}</span></span></label>)}
    </div>
      <div ref={node} className="lens"
        onMouseDown={e => { e.preventDefault(); track.current.querySelector('input:checked')?.focus({ preventScroll: true }) }}
        onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); glass.current.grab(e.clientX) }}
        onPointerMove={e => { if (glass.current.drag) pick(glass.current.pull(e.clientX)) }}
        onPointerUp={drop} onPointerCancel={drop} />
  </div>
}

/* ---------- navigation ---------- */
function Nav({ view }) {
  const ref = useRef(), [map, setMap] = useState(null), [open, setOpen] = useState(false)
  useEffect(() => {
    const el = ref.current
    const size = () => { const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight); if (bendsPage() && w) setMap({ w, h, url: navMap(w, h) }) }
    const over = () => el.style.setProperty('--away', document.querySelector('.stage:not(.no-gl)') && el.getBoundingClientRect().bottom < document.querySelector('.stage').getBoundingClientRect().bottom ? Math.min(1, scrollY / 48) : 1)
    const ro = new ResizeObserver(() => { size(); over() }); ro.observe(el); ro.observe(document.body)
    let last = scrollY
    const scrolled = () => { over(); if (Math.abs(scrollY - last) > 6) { el.toggleAttribute('data-tucked', scrollY > last && scrollY > 80); last = scrollY } }
    addEventListener('scroll', scrolled, { passive: true }); size(); over()
    return () => { ro.disconnect(); removeEventListener('scroll', scrolled) }
  }, [view])
  const links = [['home', 'Gigs'], ['bands', 'Bands'], ['post', 'Post a gig']]
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger ref={ref} data-nav className="dots" aria-label="Menu">
      {map && <svg width="0" height="0" aria-hidden="true"><filter id="bend" filterUnits="userSpaceOnUse" x="0" y="0" width={map.w} height={map.h} colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="b" /><feImage href={map.url} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="m" />
        <feDisplacementMap in="b" in2="m" scale="24" xChannelSelector="R" yChannelSelector="G" /></filter></svg>}
      <span className="nav-glass" style={map ? { backdropFilter: 'url(#bend) saturate(1.4)' } : undefined} />
      <DotsThreeVertical size={28} weight="bold" aria-hidden="true" />
    </Dialog.Trigger>
    <Dialog.Portal><Dialog.Backdrop className="scrim" /><Dialog.Popup className="menu">
      <Dialog.Title className="sr">Menu</Dialog.Title>
      <Dialog.Close className="close" aria-label="Close"><X size={22} aria-hidden="true" /></Dialog.Close>
      <nav aria-label="Main">{links.map(([to, name]) => <a key={to} href={'#' + to} aria-current={view === to ? 'page' : undefined} onClick={() => setOpen(false)}>{name}</a>)}</nav>
    </Dialog.Popup></Dialog.Portal>
  </Dialog.Root>
}

/* ---------- gig pieces ---------- */
function GigRow({ g, active, onOpen }) {
  const { applied, saved } = useApp()
  return <li><button className="row" aria-current={active || undefined} onClick={onOpen}>
    <span className="row-main"><b>{g.title}</b><span>{g.band}, {cityOf(g)}</span></span>
    <span className="row-side"><span>{applied[g.id] ? <b>Applied</b> : g.urgent ? <b className="urgent">Urgent</b> : saved[g.id] ? <b>Saved</b> : null}</span><span>{daysTo(g.dl) < 2 ? <>Closes {when(g.dl)}</> : <>By {when(g.dl)}</>}</span></span>
  </button></li>
}

function GigDetail({ g, Title = 'h2', onBand }) {
  const { applied, saved, toggle } = useApp(), on = applied[g.id], kept = saved[g.id], n = g.apps + (on ? 1 : 0)
  return <article className="detail">
    <Title className="h2">{g.title}</Title>
    <p className="by">{g.bandId ? <a href="#bands" onClick={() => onBand(g.bandId)}>{g.band}</a> : g.band}</p>
    <dl>
      <div><dt>Plays</dt><dd>{g.inst}</dd></div>
      <div><dt>Where</dt><dd>{g.loc}</dd></div>
      <div><dt>Apply by</dt><dd>{new Date(g.dl + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' })}{g.urgent && <b className="urgent"> Urgent</b>}</dd></div>
      <div><dt>Applied</dt><dd aria-live="polite">{n === 0 ? 'Nobody yet' : on ? (n === 1 ? 'Just you' : `You and ${plural(n - 1, 'other')}`) : plural(n, 'musician')}</dd></div>
    </dl>
    <p className="desc">{g.desc}</p>
    {g.mine ? <p className="note">You posted this gig.</p> : <div className="acts">
      <button className={'btn ' + (on ? 'line' : '')} onClick={() => toggle('applied', g.id)}>{on ? 'Withdraw application' : 'Apply'}</button>
      <button className="btn line" aria-pressed={!!kept} onClick={() => toggle('saved', g.id)}><BookmarkSimple size={20} weight={kept ? 'fill' : 'regular'} aria-hidden="true" />{kept ? 'Saved' : 'Save'}</button>
    </div>}
  </article>
}

const wideQ = '(min-width: 960px)'
function useWide() { const [w, s] = useState(() => matchMedia(wideQ).matches); useEffect(() => { const m = matchMedia(wideQ), f = () => s(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, []); return w }

// Detail sits beside the list when there is room, and in a sheet when there is not.
function Split({ list, open, onClose, detail }) {
  const wide = useWide()
  return <div className="split"><div>{list}</div>
    {wide ? <aside className="side">{detail}</aside>
      : <Dialog.Root open={open} onOpenChange={o => !o && onClose()}><Dialog.Portal><Dialog.Backdrop className="scrim" /><Dialog.Popup className="sheet"><Dialog.Close className="close" aria-label="Close"><X size={22} aria-hidden="true" /></Dialog.Close>{detail}</Dialog.Popup></Dialog.Portal></Dialog.Root>}
  </div>
}

/* ---------- views ---------- */
function Head({ title, children }) {
  return <header className="head"><a href="#home" className="brand-top">Find My Gig</a><div className="wrap"><h1>{title}</h1>{children}</div></header>
}

function Finder() {
  const { gigs, f, setF, sel, open, sheet, setSheet, saved, applied, setBand } = useApp()
  const cities = useMemo(() => [...new Set(gigs.map(cityOf))].sort(), [gigs])
  const rest = gigs.filter(g => (!f.city || cityOf(g) === f.city) && (!f.urgent || g.urgent) && (!f.mine || saved[g.id] || applied[g.id]))
  const counts = Object.fromEntries(OPTIONS.map(o => [o, o === 'All' ? rest.length : rest.filter(g => g.inst === o).length]))
  const shown = rest.filter(g => f.inst === 'All' || g.inst === f.inst).sort((a, b) => a.dl.localeCompare(b.dl))
  const cur = shown.find(g => g.id === sel) || shown[0], n = shown.length
  const who = f.inst === 'All' ? 'player' : PLAYER[f.inst]
  const says = f.mine ? `${n || 'No'} ${who === 'player' ? '' : who + ' '}${n === 1 ? 'gig' : 'gigs'} saved or applied for` : `${n || 'No'} ${f.urgent ? 'urgent ' : ''}${n === 1 ? 'gig needs' : 'gigs need'} a ${who}${f.city ? ' in ' + f.city : ''}`
  return <>
    <Stage value={f.inst} counts={counts} onChange={v => setF(s => ({ ...s, inst: v }))}><a href="#home" className="brand-top">Find My Gig</a><h1>What do you play?</h1></Stage>
    <div className="floor"><div className="wrap">
      <h2 className="says" role="status">{says}</h2>
      <div className="filters">
        <label className="select"><span className="sr">City</span><select value={f.city} onChange={e => setF(s => ({ ...s, city: e.target.value }))}><option value="">All cities</option>{cities.map(c => <option key={c}>{c}</option>)}</select><CaretDown size={16} weight="bold" aria-hidden="true" /></label>
        <button className="chip" aria-pressed={f.urgent} onClick={() => setF(s => ({ ...s, urgent: !s.urgent }))}>Urgent</button>
        <button className="chip" aria-pressed={f.mine} onClick={() => setF(s => ({ ...s, mine: !s.mine }))}>Yours</button>
      </div>
    </div></div>
    <div className="wrap results" id="results">
      {n ? <Split open={sheet && !!cur} onClose={() => setSheet(false)} detail={cur && <GigDetail g={cur} onBand={id => { setBand(id); setSheet(false) }} />}
        list={<ul className="rows">{shown.map(g => <GigRow key={g.id} g={g} active={g === cur} onOpen={() => open(g.id)} />)}</ul>} />
        : <div className="empty"><p>{f.mine ? 'Gigs you save or apply for show up here.' : 'Try another city or instrument.'}</p><button className="btn" onClick={() => setF(CLEAR)}>Show all gigs</button></div>}
    </div>
  </>
}
const CLEAR = { inst: 'All', city: '', urgent: false, mine: false }

function Bands() {
  const { gigs, band, setBand, open } = useApp()
  const [tab, setTab] = useState('bands'), [who, setWho] = useState(data.mus[0].u), [sheet, setSheet] = useState(false)
  const b = data.bands.find(x => x.id === band) || data.bands[0], m = data.mus.find(x => x.u === who)
  const theirs = gigs.filter(g => g.bandId === b.id).sort((a, c) => a.dl.localeCompare(c.dl))
  const pretty = u => u.replace('musician_', 'Musician ')
  return <>
    <Head title={tab === 'bands' ? 'Bands' : 'Musicians'}>
      <div className="seg" role="group" aria-label="Show">{[['bands', 'Bands'], ['mus', 'Musicians']].map(([v, l]) => <button key={v} aria-pressed={tab === v} onClick={() => { setTab(v); setSheet(false) }}>{l}</button>)}</div>
    </Head>
    <div className="wrap pad">{tab === 'bands'
      ? <Split open={sheet} onClose={() => setSheet(false)}
        list={<ul className="rows">{data.bands.map(x => <li key={x.id}><button className="row" aria-current={x === b || undefined} onClick={() => { setBand(x.id); setSheet(true) }}><span className="row-main"><b>{x.name}</b><span>{x.loc}</span></span><span className="row-side"><span /><span>{plural(gigs.filter(g => g.bandId === x.id).length, 'open gig')}</span></span></button></li>)}</ul>}
        detail={<article className="detail"><h2 className="h2">{b.name}</h2><p className="by">{b.loc}</p><p className="desc">{b.bio}</p>
          <h3>Open gigs</h3><ul className="rows small">{theirs.map(g => <li key={g.id}><a className="row" href="#home" onClick={() => open(g.id, true)}><span className="row-main"><b>{g.title}</b><span>{cityOf(g)}</span></span><span className="row-side"><span /><span>By {when(g.dl)}</span></span></a></li>)}</ul>
          <h3>Reviews</h3><ul className="revs">{b.rev.map(([s, t, g], i) => <li key={i}><span className="stars" role="img" aria-label={`${s} out of 5 stars`}>{[1, 2, 3, 4, 5].map(k => <Star key={k} size={16} weight={k <= s ? 'fill' : 'regular'} />)}</span><p>{t}</p><small>{g}</small></li>)}</ul>
        </article>} />
      : <Split open={sheet} onClose={() => setSheet(false)}
        list={<ul className="rows">{data.mus.map(x => <li key={x.u}><button className="row" aria-current={x.u === who || undefined} onClick={() => { setWho(x.u); setSheet(true) }}><span className="row-main"><b>{pretty(x.u)}</b><span>{x.loc}</span></span><span className="row-side"><span /><span>{x.inst}</span></span></button></li>)}</ul>}
        detail={<article className="detail"><h2 className="h2">{pretty(m.u)}</h2><p className="by">{m.inst}, {m.loc}</p><p className="desc">{m.bio}</p></article>} />}
    </div>
  </>
}

const BLANK = { title: '', inst: '', dl: '', venue: '', city: '', desc: '', urgent: false }
function Post() {
  const { draft: d, setDraft, addGig } = useApp(), [err, setErr] = useState({}), form = useRef()
  const set = (k, v) => { setDraft(s => ({ ...s, [k]: v })); setErr(e => ({ ...e, [k]: undefined })) }
  const submit = e => {
    e.preventDefault(); const x = {}
    if (!d.title.trim()) x.title = 'Give the gig a title.'
    if (!d.inst) x.inst = 'Choose an instrument.'
    if (!d.dl) x.dl = 'Choose a date.'; else if (d.dl < TODAY) x.dl = 'Choose today or later.'
    if (!d.venue.trim()) x.venue = 'Add the venue.'
    if (!d.city.trim()) x.city = 'Add the city.'
    if (!d.desc.trim()) x.desc = 'Say what you need.'
    setErr(x)
    const first = Object.keys(x)[0]
    if (first) form.current.elements[first].focus(); else addGig()
  }
  const p = k => ({ id: k, name: k, value: d[k], onChange: e => set(k, e.target.value), 'aria-invalid': !!err[k], 'aria-describedby': err[k] ? k + '-e' : undefined })
  const F = (k, label, el, hint) => <div className={'field f-' + k}><label htmlFor={k}>{label}</label>{el}{err[k] ? <p id={k + '-e'} className="err">{err[k]}</p> : hint && <p className="hint">{hint}</p>}</div>
  return <>
    <Head title="Post a gig" />
    <form ref={form} className="wrap form" noValidate onSubmit={submit}>
      {F('title', 'Title', <input {...p('title')} maxLength={50} autoComplete="off" />, `${d.title.length} of 50`)}
      {F('inst', 'Instrument', <span className="select box"><select {...p('inst')}><option value="">Choose one</option>{INST.map(i => <option key={i}>{i}</option>)}</select><CaretDown size={16} weight="bold" aria-hidden="true" /></span>)}
      {F('dl', 'Apply by', <input type="date" min={TODAY} {...p('dl')} />)}
      {F('venue', 'Venue', <input {...p('venue')} autoComplete="off" />)}
      {F('city', 'City', <input {...p('city')} autoComplete="off" />)}
      {F('desc', 'Description', <textarea rows={5} {...p('desc')} />)}
      <label className="check"><input type="checkbox" checked={d.urgent} onChange={e => set('urgent', e.target.checked)} />Mark as urgent</label>
      <button className="btn">Post gig</button>
    </form>
  </>
}

/* ---------- app ---------- */
const VIEWS = { home: Finder, bands: Bands, post: Post }
const readHash = () => { const h = location.hash.slice(1); return VIEWS[h] ? h : 'home' }
function App() {
  const [view, setView] = useState(readHash)
  const [applied, setApplied] = useState({}), [saved, setSaved] = useState({}), [mine, setMine] = useState([]), [draft, setDraft] = useState(BLANK)
  const [f, setF] = useState(CLEAR)
  const [sel, setSel] = useState(null), [sheet, setSheet] = useState(false), [band, setBand] = useState(1)
  useEffect(() => { const h = () => { setView(readHash()); scrollTo(0, 0); if (jump.current) { jump.current = false; requestAnimationFrame(() => document.getElementById('results')?.scrollIntoView()) } }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h) }, [])
  useEffect(() => { document.title = { home: 'Find My Gig', bands: 'Bands | Find My Gig', post: 'Post a gig | Find My Gig' }[view] }, [view])
  const live = useRef(); live.current = { applied, saved, mine, draft, f }
  useEffect(() => {
    const hot = window.claude?.hot
    hot?.snapshot?.(() => live.current)
    hot?.ready?.(d => { if (!d) return; d.applied && setApplied(d.applied); d.saved && setSaved(d.saved); d.mine && setMine(d.mine); d.draft && setDraft({ ...BLANK, ...d.draft }); d.f && setF(s => ({ ...s, ...d.f })) })
  }, [])
  const jump = useRef(false)
  const gigs = useMemo(() => [...mine, ...data.gigs], [mine])
  const ctx = {
    gigs, applied, saved, f, setF, sel, sheet, setSheet, band, setBand, draft, setDraft,
    open: (id, reset) => { if (reset) { setF(CLEAR); jump.current = true } setSel(id); setSheet(true) },
    toggle: (k, id) => (k === 'applied' ? setApplied : setSaved)(s => ({ ...s, [id]: !s[id] })),
    addGig: () => { const id = 1000 + mine.length; setMine(m => [{ id, title: draft.title.trim(), inst: draft.inst, dl: draft.dl, urgent: draft.urgent, desc: draft.desc.trim(), loc: `${draft.venue.trim()}, ${draft.city.trim()}`, band: 'Your band', apps: 0, mine: true }, ...m]); setDraft(BLANK); setF(CLEAR); setSel(id); setSheet(true); jump.current = true; location.hash = 'home' },
  }
  const View = VIEWS[view]
  return <App_ value={ctx}>
    <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main').focus() }}>Skip to content</a>
    <Nav view={view} />
    <main id="main" tabIndex={-1} key={view}><View /></main>
    <footer className="wrap foot"><span>Find My Gig</span><span>Prototype with sample data.</span></footer>
  </App_>
}
createRoot(document.getElementById('root')).render(<App />)
