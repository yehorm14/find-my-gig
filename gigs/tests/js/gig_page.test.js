const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { run, tick, target } = require('./fake_gigs_page.js');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');

function load(files, page) {
    const ctx = vm.createContext({
        AbortController, Error, Promise,
        DOMParser: class { parseFromString(answer) { return answer; } },
        showMessage: (...message) => page.messages.push(message),
        drawMaps: () => { page.maps++; },
        fetch: async to => { page.requests.push(to); return page.reply(); },
        window: page.window, document: page.document,
    });
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    page.document.fire('DOMContentLoaded');
    return ctx;
}

function details(words, kept = []) {
    const part = target({
        id: 'gig-details', words, childNodes: [words],
        replaceChildren(...nodes) { this.words = nodes[0]; },
        querySelectorAll: selector => (selector === '[data-keep]' ? kept : []),
    });
    Object.defineProperty(part, 'innerHTML', { get() { return this.words; } });
    return part;
}

function gigPage(fresh) {
    const part = details('Apply');
    const page = { messages: [], requests: [], maps: 0, part, window: target({ location: { pathname: '/gigs/7/', assign() {} } }) };
    page.document = target({ body: { className: '' }, activeElement: null, querySelectorAll: () => [part] });
    page.reply = () => ({ ok: true, text: async () => ({ body: { className: '' }, getElementById: () => fresh }) });
    return page;
}

const changed = page => page.document.fire('gig-changed', { detail: { failure: 'Reload it.' } });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('after a change the full page takes the new details from its own address', async () => {
    const page = gigPage(details('Withdraw'));
    load(['live_parts.js', 'gig_page.js'], page);
    changed(page);
    await tick();
    assert.deepStrictEqual([page.requests, page.part.words, page.maps, page.messages], [['/gigs/7/'], 'Withdraw', 1, []]);
});

test('when that fails the details stay and the person is told', async () => {
    const page = gigPage(details('Withdraw'));
    load(['live_parts.js', 'gig_page.js'], page);
    page.reply = () => ({ ok: false, status: 500 });
    changed(page);
    await tick();
    assert.deepStrictEqual([page.part.words, page.messages], ['Apply', [['Reload it.', 'error']]]);
});

test('a map that is drawn already is kept, another one is not', () => {
    for (const [keep, kept] of [['7', true], ['8', false]]) {
        const drawn = target({ dataset: { keep: '7' } });
        const page = gigPage();
        const ctx = load(['live_parts.js'], page);
        let used = null;
        const replacement = target({ dataset: { keep }, replaceWith(element) { used = element; } });
        ctx.keepMarkedElements(details('', [drawn]), details('', [replacement]));
        assert.strictEqual(used, kept ? drawn : null);
    }
});

function mapPage(maps) {
    const page = { messages: [], requests: [], drawn: [], window: target(), document: target({ querySelectorAll: () => maps, getElementById: () => null }) };
    page.google = { maps: { Map: class { constructor(place) { page.drawn.push(place); } }, Marker: class {} } };
    return page;
}

function mapPlace({ isShown = true, lat = '0.0' } = {}) {
    const attributes = { 'data-lat': lat, 'data-lng': '-4.25', 'data-title': 'Gig' };
    return target({ hidden: true, getAttribute: name => attributes[name], parentElement: { getClientRects: () => (isShown ? [{}] : []) } });
}

test('a map is drawn once, only where it can be seen, and has no box before that', () => {
    const [seen, unseen, broken] = [mapPlace(), mapPlace({ isShown: false }), mapPlace({ lat: '' })];
    const page = mapPage([seen, unseen, broken]);
    const ctx = load(['gigs.js'], page);
    vm.runInContext('drawMaps()', ctx);
    assert.strictEqual(page.drawn.length, 0, 'the Google script is not there yet');
    ctx.google = page.window.google = page.google;
    vm.runInContext('drawMaps(); drawMaps();', ctx);
    assert.deepStrictEqual(page.drawn, [seen]);
    assert.deepStrictEqual([seen.hidden, unseen.hidden, broken.hidden], [false, true, true]);
});

test('a form is sent once, and again after coming back to it', () => {
    const form = target();
    const page = { messages: [], requests: [], window: target(), document: target({ querySelectorAll: () => [form] }) };
    load(['send_once.js'], page);
    assert.deepStrictEqual([form.fire('submit').prevented, form.fire('submit').prevented], [false, true]);
    page.window.fire('pageshow');
    assert.ok(!form.fire('submit').prevented);
});

run(tests);
