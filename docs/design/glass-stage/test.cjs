// NODE_PATH must reach playwright. Run: node test.cjs  (after npx vite build)
const { chromium } = require('playwright'), assert = require('assert'), path = require('path'), fs = require('fs')
const url = 'file://' + path.join(__dirname, 'dist/index.html'), out = process.argv[2] || '/tmp/mix'
fs.mkdirSync(out, { recursive: true })
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], errs = []
const D = { viewport: { width: 1440, height: 900 } }, P = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const n = p => p.locator('.results .row').count(), says = p => p.locator('.says').innerText(), picked = p => p.locator('input[name=Instrument]:checked').getAttribute('aria-label')
const tests = {
  async mouse(open) {
    const p = await open(D); assert.equal(await n(p), 30)
    const l = await p.locator('.lens').boundingBox(), y = l.y + l.height * .7, x = l.x + l.width / 2
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 400, y, { steps: 10 }); await p.waitForTimeout(150)
    assert.notEqual(await n(p), 30, 'list changes before letting go'); await p.screenshot({ path: out + '/x-drag.png' })
    const b = await p.locator('.slide label').nth(4).boundingBox(); await p.mouse.move(b.x + b.width / 2, y, { steps: 10 }); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(1500)
    assert.equal(await says(p), '6 gigs need a drummer'); assert.equal(await n(p), 6); assert.equal(await p.evaluate(() => scrollY + getSelection().toString().length), 0)
    const c = await p.locator('.lens').boundingBox(); assert.ok(Math.abs(c.x - b.x) < 2, 'glass rests on the label')
    const g = await p.locator('.slide label').nth(5).boundingBox(); await p.mouse.click(g.x + g.width / 2, 400); await p.waitForTimeout(1200); assert.match(await says(p), /guitarist/)
    let idle; for (let i = 0; i < 5; i++) { idle = await p.evaluate(() => new Promise(r => { let c = 0; const o = WebGLRenderingContext.prototype.drawArrays; WebGLRenderingContext.prototype.drawArrays = function (...a) { c++; return o.apply(this, a) }; setTimeout(() => r(c), 800) })); if (!idle) break }
    assert.equal(idle, 0, 'drawing stops once the glass is at rest')
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(900); assert.match(await says(p), /drummer/); await p.screenshot({ path: out + '/x-focus.png' })
  },
  async menu(open) {
    for (const s of [D, P]) {
      const p = await open(s), top = () => p.locator('.dots').evaluate(e => e.getBoundingClientRect().bottom), to = async y => { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(450) }
      await p.click('.dots'); await p.waitForTimeout(450); assert.equal(await p.locator('.menu a').count(), 3); await p.screenshot({ path: out + `/x-menu-${s.viewport.width}.png` })
      await p.keyboard.press('Escape'); await p.waitForTimeout(450); assert.equal(await p.locator('.menu').count(), 0); assert.equal(await p.evaluate(() => document.activeElement.ariaLabel), 'Menu')
      await p.evaluate(() => document.activeElement.blur()); await to(600); assert.ok(await top() < 0, 'button leaves while reading down'); await to(400); assert.ok(await top() > 40, 'and returns on the way up')
      await p.click('.dots'); await p.click('.menu >> text=Bands'); await p.waitForTimeout(450); assert.equal(await p.locator('h1').innerText(), 'Bands'); assert.equal(await p.locator('.menu').count(), 0)
    }
  },
  async touch(open) {
    const p = await open(P), c = await p.context().newCDPSession(p)
    const swipe = async (x, y, dx, dy) => { await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 10, y: y + dy * i / 10 }] }); await p.waitForTimeout(16) } await p.waitForTimeout(100); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(900) }
    let l = await p.locator('.lens').boundingBox(); const mid = () => [l.x + l.width / 2, l.y + l.height * .7]
    await swipe(...mid(), 124, 0); assert.match(await picked(p), /^Bass/); assert.equal(await n(p), 9)
    await swipe(300, 200, -150, 0); assert.match(await picked(p), /^Vocals/)
    await p.touchscreen.tap(195, 250); await p.waitForTimeout(600); assert.match(await picked(p), /^Vocals/)
    l = await p.locator('.lens').boundingBox(); await swipe(...mid(), 0, -250)
    assert.ok(await p.evaluate(() => scrollY) > 100, 'a thumb on the glass still scrolls the page'); assert.match(await picked(p), /^Vocals/)
    await p.locator('.row').nth(1).tap(); await p.waitForTimeout(700); await p.locator('.sheet .btn').first().tap(); assert.match(await p.locator('.sheet').innerText(), /Withdraw/); await p.screenshot({ path: out + '/x-sheet.png' })
    await p.locator('.close').tap(); await p.waitForTimeout(500); assert.equal(await p.locator('.sheet').count(), 0)
    for (const h of ['#home', '#bands', '#post']) { await p.goto(url + h); await p.waitForTimeout(400); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('a,button,select,.slide input,.check,input:not([type=radio]):not([type=checkbox])')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 1 && (r.height < 43.9 || r.width < 40) }).map(e => e.outerHTML.slice(0, 80))), []) }
  },
  async flow(open) {
    const p = await open(D), menu = async () => { await p.mouse.move(700, 450); await p.mouse.wheel(0, -40); await p.waitForTimeout(400); await p.evaluate(() => scrollY > 80 && document.querySelector('.dots').hasAttribute('data-tucked')) && await p.mouse.wheel(0, -200); await p.click('.dots') }
    await p.selectOption('.filters select', 'Glasgow'); const g = await n(p); assert.ok(g > 0 && g < 30); assert.match(await says(p), /in Glasgow/)
    assert.equal(+(await p.locator('.slide .num').first().textContent()), g, 'counts on the slide follow the filters'); await p.selectOption('.filters select', '')
    await p.click('.chip:has-text("Urgent")'); assert.equal(await n(p), 14); await p.click('.chip:has-text("Urgent")')
    await p.click('.chip:has-text("Yours")'); assert.equal(await p.locator('.empty').count(), 1); await p.screenshot({ path: out + '/x-empty.png' }); await p.click('text=Show all gigs')
    await p.locator('.row').nth(3).click(); await p.click('.acts .btn:first-child'); await menu(); await p.click('.menu >> text=Bands'); await p.waitForTimeout(300); await menu(); await p.click('.menu >> text=Gigs'); await p.waitForTimeout(500)
    await p.click('.chip:has-text("Yours")'); assert.equal(await n(p), 1); await p.click('text=Withdraw application'); assert.equal(await n(p), 0); await p.click('text=Show all gigs')
    await menu(); await p.click('.menu >> text=Post a gig'); await p.click('text=Post gig'); assert.equal(await p.locator('.err').count(), 6)
    await p.fill('#title', 'Slide player for blues night'); await p.selectOption('#inst', 'Guitar'); await p.fill('#dl', '2027-01-09'); await p.fill('#venue', 'The Tin Shed'); await p.fill('#city', 'Swansea'); await p.fill('#desc', 'One set, bring your own slide.')
    await p.click('text=Post gig'); await p.waitForTimeout(600); assert.equal(await n(p), 31); assert.match(await p.locator('.detail').innerText(), /You posted this gig/)
    await p.selectOption('.filters select', 'Swansea'); assert.equal(await n(p), 1)
    await p.goto(url + '#bands'); await p.locator('.detail .rows .row').first().click(); await p.waitForTimeout(500); assert.equal(await p.locator('#results').count(), 1); await p.screenshot({ path: out + '/x-scroll.png' })
  },
  async restore(open) {
    const p = await open(D, '#post', () => { window.claude = { hot: { snapshot: f => { window.__s = f }, ready: f => f({ draft: { title: 'Kept' } }) } } })
    assert.equal(await p.inputValue('#title'), 'Kept'); assert.equal((await p.evaluate(() => window.__s())).draft.title, 'Kept')
  },
  async fallbacks(open, b) {
    const noGl = () => { HTMLCanvasElement.prototype.getContext = (o => function (t, ...a) { return t.startsWith('webgl') ? null : o.call(this, t, ...a) })(HTMLCanvasElement.prototype.getContext) }
    let p = await open({ ...D }, '', noGl); await p.locator('.slide input').nth(2).click({ force: true }); assert.equal(await n(p), 9); await p.waitForFunction(() => { const a = document.querySelector('.lens').getBoundingClientRect(), z = document.querySelectorAll('.slide label')[2].getBoundingClientRect(); return Math.abs(a.x - z.x) < 2 }, null, { timeout: 20000 }); const a = await p.locator('.lens').boundingBox(), z = await p.locator('.slide label').nth(2).boundingBox(); await p.screenshot({ path: out + '/x-nogl.png' }); assert.ok(Math.abs(a.x - z.x) < 2, 'plain glass reaches the label')
    p = await open(P, '', noGl); await p.screenshot({ path: out + '/x-nogl-phone.png' })
    p = await open({ ...D, reducedMotion: 'reduce' }); await p.locator('.slide input').nth(3).click({ force: true }); await p.waitForTimeout(150); assert.match(await says(p), /singer/); await p.screenshot({ path: out + '/x-calm.png' })
    p = await b.newPage(D); await (await p.context().newCDPSession(p)).send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] }); await p.goto(url); await p.waitForTimeout(900); await p.screenshot({ path: out + '/x-solid.png' })
  },
  async widths(open) {
    await Promise.all([320, 700, 760, 960, 1100, 1920].map(async w => { const p = await open({ viewport: { width: w, height: 800 } }); await p.screenshot({ path: `${out}/x-w${w}.png` }); for (const h of ['#home', '#bands', '#post']) { await p.goto(url + h); await p.waitForTimeout(250); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + h) } }))
  },
}
;(async () => {
  const b = await chromium.launch({ args }); let bad = 0
  const open = async (o, hash = '', init) => { const p = await b.newPage(o); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); if (init) await p.addInitScript(init); await p.goto(url + hash); await p.waitForTimeout(1000); return p }
  await Promise.all(Object.entries(tests).map(async ([k, f]) => { try { await f(open, b); console.log('ok  ', k) } catch (e) { bad++; console.log('FAIL', k, e.message.slice(0, 600)) } }))
  console.log(errs.length ? 'console errors: ' + errs.slice(0, 3) : 'no console errors'); await b.close(); process.exit(bad || errs.length ? 1 : 0)
})()
