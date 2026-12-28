const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');
const COLUMN = 50;
const WIDTH = 7 * COLUMN;

function element(box, more = {}) {
    const listeners = {};
    const classes = new Set(more.classes);
    return Object.assign({
        style: { setProperty(name, value) { this[name] = value; } }, dataset: {}, attributes: {}, textContent: '7',
        classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
        fire(type, event = {}) {
            const sent = { button: 0, isPrimary: true, pointerId: 1, pointerType: 'touch', target: this, preventDefault() {}, ...event };
            (listeners[type] || []).forEach(fn => fn(sent));
        },
        dispatchEvent(event) { this.fire(event.type); (more.bubblesTo || []).forEach(parent => parent.fire(event.type)); },
        toggleAttribute(name, on) { if (on) this.attributes[name] = ''; else delete this.attributes[name]; },
        setPointerCapture() {}, focus() {}, closest: () => null,
        getBoundingClientRect: () => ({ left: box.x, top: box.y, width: box.w, height: box.h }),
    }, more);
}

function graphics(calls) {
    return new Proxy({}, { get: (_, name) => (/^[A-Z_0-9]+$/.test(name) ? name : (...args) => {
        calls.push([name, ...args]);
        return ['getProgramParameter', 'createShader', 'createProgram', 'createTexture'].includes(name) ? {} : 0;
    }) });
}

function load({ webgl = true, calm = false, chosen = 0 } = {}) {
    const calls = [];
    const frames = [];
    const pictures = [];
    const clock = { now: 1000 };
    const form = element({});
    const track = element({ x: 0, y: 376, w: WIDTH, h: 124 });
    const rows = [];
    const radios = [];
    for (let i = 0; i < 7; i++) {
        rows.push(element({ x: i * COLUMN, y: 376, w: COLUMN, h: 124 }));
        radios.push(element({}, { checked: i === chosen, bubblesTo: [track, form] }));
    }
    radios.forEach(radio => {
        let checked = radio.checked;
        Object.defineProperty(radio, 'checked', {
            get: () => checked,
            set(on) { if (on) radios.forEach(other => { if (other !== radio) other.checked = false; }); checked = on; },
        });
    });
    track.querySelectorAll = selector => (selector === 'input' ? radios : rows);
    track.closest = () => form;
    const wall = element({ x: 0, y: 0, w: WIDTH, h: 436 });
    const pane = element({}, { hidden: true });
    const canvas = element({}, { getContext: () => (webgl ? graphics(calls) : null) });
    const stage = element({ x: 0, y: 0, w: WIDTH, h: 500 }, {
        classes: ['no-gl'], clientWidth: WIDTH, clientHeight: 500,
        querySelector: selector => ({ '.wall': wall, '.slide': track, '.lens': pane, canvas })[selector],
        querySelectorAll: () => [],
    });
    const nav = element({ x: 290, y: 8, w: 48, h: 48 });
    const document = element({}, {
        hidden: false, getElementById: id => ({ stage, 'menu-button': nav })[id],
        createElement: () => ({ getContext: () => ({ scale() {}, fillText() {}, drawImage() {} }) }),
    });
    const ctx = vm.createContext({
        document, window: element({}), devicePixelRatio: 1, scrollY: 0, performance: { now: () => clock.now }, Event,
        matchMedia: query => element({}, { matches: calm && query.includes('motion') }),
        getComputedStyle: () => ({ getPropertyValue: () => '64px', borderTopLeftRadius: '24px' }),
        requestAnimationFrame: fn => frames.push(fn),
        IntersectionObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, MutationObserver: class { observe() {} },
        Image: class { constructor() { pictures.push(this); } },
    });
    for (const file of ['art.js', 'stage.js', 'glass.js', 'slide.js']) vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    document.fire('DOMContentLoaded');
    const nextFrame = () => { clock.now += 16; frames.splice(0).forEach(fn => fn(clock.now)); };
    const settle = () => { let count = 0; while (frames.length && count < 500) { nextFrame(); count++; } return count; };
    const chosenNow = () => radios.findIndex(radio => radio.checked);
    const paneAt = () => parseFloat(pane.style.transform.match(/\((.*?)px/)[1]);
    const move = (to, steps = 10, pause = 16) => {
        const from = move.at;
        for (let i = 1; i <= steps; i++) { clock.now += pause; pane.fire('pointermove', { clientX: from + (to - from) * i / steps }); }
        move.at = to;
    };
    const press = at => { move.at = at; pane.fire('pointerdown', { clientX: at }); };
    const drew = () => calls.filter(([name]) => name === 'drawArrays').length;
    const colors = vm.runInContext('stagePictures.colors', ctx);
    return { colors, calls, frames, pictures, clock, form, wall, pane, canvas, stage, document, radios, nav, nextFrame, settle, chosenNow, paneAt, move, press, drew };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the drag chooses while it moves, and the glass rests on the choice', () => {
    const page = load();
    let changes = 0;
    page.form.addEventListener('change', () => { changes++; });
    page.settle();
    page.press(25);
    page.move(25 + 2 * COLUMN);
    assert.strictEqual(page.chosenNow(), 2);
    assert.strictEqual(changes, 2);
    page.clock.now += 200;
    page.pane.fire('pointerup');
    page.settle();
    assert.strictEqual(page.paneAt(), 2 * COLUMN);
});

test('a thumb that scrolls the page changes nothing, even when it wanders sideways first', () => {
    for (const sideways of [0, 8, 24, 60]) {
        const page = load({ chosen: 3 });
        page.settle();
        page.press(175);
        page.move(175 + sideways, 3, 5);
        page.pane.fire('pointercancel');
        page.settle();
        assert.strictEqual(page.chosenNow(), 3, `${sideways} px`);
        assert.strictEqual(page.paneAt(), 3 * COLUMN);
    }
});

test('a second finger does not move the glass', () => {
    const page = load();
    page.settle();
    page.press(25);
    page.pane.fire('pointerdown', { clientX: 300, isPrimary: false });
    page.pane.fire('pointermove', { clientX: 300, isPrimary: false });
    assert.strictEqual(page.chosenNow(), 0);
});

test('a swipe on the stage goes one further and stops at the ends', () => {
    const page = load({ chosen: 5 });
    const swipe = by => { page.wall.fire('pointerdown', { clientX: 200, clientY: 100 }); page.wall.fire('pointerup', { clientX: 200 + by, clientY: 100 }); page.settle(); };
    swipe(-100);
    assert.strictEqual(page.chosenNow(), 6);
    swipe(-100);
    assert.strictEqual(page.chosenNow(), 6);
    swipe(100);
    assert.strictEqual(page.chosenNow(), 5);
    swipe(20);
    assert.strictEqual(page.chosenNow(), 5);
});

test('a tap chooses the instrument under it, a press on a link does not', () => {
    const page = load({ chosen: 3 });
    page.settle();
    const tap = more => { page.wall.fire('pointerdown', { clientX: WIDTH / 2, clientY: 300, ...more }); page.wall.fire('pointerup', { clientX: WIDTH / 2, clientY: 300 }); };
    page.radios[0].checked = true;
    tap({ target: { closest: () => ({}) } });
    assert.strictEqual(page.chosenNow(), 0);
    tap();
    assert.strictEqual(page.chosenNow(), 3);
});

test('an arrow key, which the browser turns into a change, moves the glass', () => {
    const page = load();
    page.settle();
    page.radios[1].checked = true;
    page.radios[1].dispatchEvent({ type: 'change' });
    assert.ok(page.settle() > 3, 'it glides');
    assert.strictEqual(page.paneAt(), COLUMN);
});

test('filters put back after a failure move the glass back', () => {
    const page = load();
    page.settle();
    page.radios[4].checked = true;
    page.form.fire('filters-restored');
    page.settle();
    assert.strictEqual(page.paneAt(), 4 * COLUMN);
});

test('drawing stops when nothing moves and while the tab is hidden', () => {
    const page = load();
    page.radios[6].checked = true;
    page.form.fire('filters-restored');
    assert.ok(page.settle() < 200);
    assert.strictEqual(page.frames.length, 0);
    const before = page.drew();
    assert.ok(before > 0);
    page.document.hidden = true;
    page.radios[0].checked = true;
    page.form.fire('filters-restored');
    assert.strictEqual(page.frames.length, 0);
    assert.strictEqual(page.drew(), before);
    page.document.hidden = false;
    page.document.fire('visibilitychange');
    page.settle();
    assert.strictEqual(page.paneAt(), 0);
});

test('with reduced motion the glass jumps', () => {
    const page = load({ calm: true });
    page.settle();
    page.radios[5].checked = true;
    page.form.fire('filters-restored');
    assert.strictEqual(page.settle(), 1);
    assert.strictEqual(page.paneAt(), 5 * COLUMN);
});

test('the flat pictures stay until the drawings are ready, and come back when WebGL is lost', () => {
    const page = load();
    const flat = () => page.stage.classList.contains('no-gl');
    page.settle();
    assert.ok(flat());
    assert.strictEqual(page.nav.style['--away'], 1);
    page.pictures.slice(-2).forEach(picture => picture.onload());
    page.settle();
    assert.ok(!flat());
    assert.strictEqual(page.nav.style['--away'], 0);
    page.canvas.fire('webglcontextlost');
    page.settle();
    assert.ok(flat());
    assert.strictEqual(page.nav.style['--away'], 1);
    const drawn = page.drew();
    page.radios[2].checked = true;
    page.form.fire('filters-restored');
    page.settle();
    assert.strictEqual(page.paneAt(), 2 * COLUMN);
    assert.strictEqual(page.drew(), drawn);
    page.canvas.fire('webglcontextrestored');
    page.pictures.slice(-2).forEach(picture => picture.onload());
    page.settle();
    assert.ok(!flat());
});

test('without WebGL the plain pane still works', () => {
    const page = load({ webgl: false });
    page.settle();
    page.press(25);
    page.move(25 + COLUMN);
    page.clock.now += 200;
    page.pane.fire('pointerup');
    page.settle();
    assert.strictEqual(page.chosenNow(), 1);
    assert.strictEqual(page.paneAt(), COLUMN);
    assert.ok(page.stage.classList.contains('no-gl'));
    assert.ok(!page.pane.hidden);
});

function contrastOnWhite(hex, strength) {
    const parts = [1, 3, 5].map(at => {
        const mixed = 1 - strength * (1 - parseInt(hex.slice(at, at + 2), 16) / 255);
        return mixed <= .04045 ? mixed / 12.92 : ((mixed + .055) / 1.055) ** 2.4;
    });
    return 1.05 / (.2126 * parts[0] + .7152 * parts[1] + .0722 * parts[2] + .05);
}

test('the solid pane for more contrast shows its name and number in a colour that stands out from white', () => {
    const page = load();
    const shader = page.calls.filter(([name]) => name === 'shaderSource').at(-1)[2];
    const ink = shader.match(/if\(M\.w>\.5\) g=mix\(vec3\(1\.\),u(\w+),word/)[1];
    for (const strength of [1, .7]) assert.ok(contrastOnWhite(page.colors[ink], strength) >= 4.5, `${ink} at ${strength}`);
});

test('the bent edge of the glass does not bend the words, which would cut narrow labels', () => {
    const shader = load().calls.filter(([name]) => name === 'shaderSource').at(-1)[2];
    assert.ok(shader.includes('word(base)'));
    assert.ok(!shader.includes('word(base+off'));
});

let failed = 0;
for (const [name, fn] of tests) {
    try { fn(); console.log('ok -', name); }
    catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
}
process.exit(failed ? 1 : 0);
