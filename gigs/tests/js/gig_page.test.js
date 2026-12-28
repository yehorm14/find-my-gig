const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { run, tick, target } = require('./fake_list_page.js');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');

function load(files, page) {
    const ctx = vm.createContext({
        AbortController, Error, Promise, performance,
        DOMParser: class { parseFromString(answer) { return answer; } },
        showMessage: (...message) => page.messages.push(message),
        endChanges: () => { page.ended++; },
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
    const page = { messages: [], requests: [], ended: 0, part, window: target({ location: { pathname: '/dashboard/inbox/', search: '?page=2', assign() {} } }) };
    page.document = target({ body: { className: '' }, activeElement: null, querySelectorAll: () => [part] });
    page.reply = () => ({ ok: true, text: async () => ({ body: { className: '' }, getElementById: () => fresh }) });
    return page;
}

const changed = page => page.document.fire('details-changed', { detail: { failure: 'Reload it.' } });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('after a change a page without a chosen item takes the new parts from its own address', async () => {
    const page = gigPage(details('Withdraw'));
    load(['live_parts.js', 'details_page.js'], page);
    changed(page);
    await tick();
    assert.deepStrictEqual([page.requests, page.part.words, page.messages, page.ended], [['/dashboard/inbox/?page=2'], 'Withdraw', [], 1]);
});

test('when that fails the details stay and the person is told', async () => {
    const page = gigPage(details('Withdraw'));
    load(['live_parts.js', 'details_page.js'], page);
    page.reply = () => ({ ok: false, status: 500 });
    changed(page);
    await tick();
    assert.deepStrictEqual([page.part.words, page.messages, page.ended], ['Apply', [['Reload it.', 'error']], 1]);
});

test('the map of the same gig is kept, that of another gig is not', () => {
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

const SCRIPT = 'https://maps.googleapis.com/maps/api/js?key=k&callback=initMap';

function mapPage() {
    const page = { messages: [], cleared: 0, drawn: [], scripts: [], places: [], window: target() };
    page.document = target({
        page, activeElement: null, getElementById: () => null,
        head: { append(script) { page.scripts.push(script); } },
        createElement: () => target({ remove() { this.isRemoved = true; } }),
        querySelectorAll: () => page.places.filter(place => !('waits' in place.dataset)),
    });
    const ctx = load(['gigs.js'], page);
    ctx.clearStatusMessages = () => { page.cleared++; };
    page.arrive = () => {
        ctx.google = page.window.google = { maps: { Map: class { constructor(place) { page.drawn.push(place); } }, Marker: class {} } };
        page.window.initMap();
    };
    page.fail = () => page.scripts.at(-1).fire('error');
    page.press = button => page.document.fire('click', { target: button });
    page.show = (place = mapPlace({ waits: '' })) => {
        page.places.forEach(old => { old.button.isConnected = false; });
        page.places = [place];
        return place;
    };
    return page;
}

function mapPlace({ lat = '0.0', ...dataset } = {}) {
    const attributes = { 'data-lat': lat, 'data-lng': '-4.25', 'data-title': 'Gig' };
    const place = target({ hidden: true, dataset, getAttribute: name => attributes[name] });
    place.button = target({ dataset: { showMap: SCRIPT }, textContent: 'Show map', nextElementSibling: place, remove() { this.isConnected = false; } });
    place.button.matches = selector => selector === '[data-show-map]';
    place.button.closest = selector => (place.button.matches(selector) ? place.button : null);
    place.previousElementSibling = place.button;
    return place;
}

test('nothing is requested from Google and no map is drawn until Show map is pressed', () => {
    const page = mapPage();
    const place = page.show();
    page.press(target({ closest: () => null }));
    assert.deepStrictEqual([page.scripts.length, page.drawn.length, place.hidden], [0, 0, true]);
    page.press(place.button);
    page.press(place.button);
    assert.deepStrictEqual(page.scripts.map(script => script.src), [SCRIPT]);
    assert.strictEqual(place.button.textContent, 'Loading the map');
    page.arrive();
    page.window.initMap();
    assert.deepStrictEqual(page.drawn, [place]);
    assert.deepStrictEqual([place.hidden, place.button.isConnected], [false, false]);
});

test('another gig has its own button, and its map needs its own press but not the script again', () => {
    const page = mapPage();
    page.press(page.show().button);
    page.arrive();
    const other = page.show();
    page.window.initMap();
    assert.strictEqual(page.drawn.length, 1);
    page.press(other.button);
    assert.deepStrictEqual([page.scripts.length, page.drawn.length, page.drawn[1]], [1, 2, other]);
});

test('a gig chosen while the script loads gets no map without a press', () => {
    const page = mapPage();
    page.press(page.show().button);
    const other = page.show();
    page.arrive();
    assert.deepStrictEqual([page.drawn.length, other.hidden], [0, true]);
});

test('when the script fails the person is told, there is no empty box and the button works again', () => {
    const page = mapPage();
    const place = page.show();
    page.press(place.button);
    page.fail();
    assert.deepStrictEqual(page.messages, [['Could not load the map. Please try again.', 'error']]);
    assert.deepStrictEqual([place.hidden, place.button.textContent, page.scripts[0].isRemoved], [true, 'Show map', true]);
    page.press(place.button);
    assert.strictEqual(page.cleared, 2);
    page.arrive();
    assert.deepStrictEqual([page.scripts.length, page.drawn.length], [2, 1]);
});

test('a map that fails after another gig was chosen says nothing about that gig', () => {
    const page = mapPage();
    page.press(page.show().button);
    page.show();
    page.fail();
    assert.deepStrictEqual(page.messages, []);
});

test('the focus goes from the button to the map', () => {
    const page = mapPage();
    const place = page.show();
    Object.assign(place, { page });
    page.document.activeElement = place.button;
    page.press(place.button);
    page.arrive();
    assert.strictEqual(page.document.activeElement, place);
});

test('on the other pages the script draws each map with coordinates once and removes nothing', () => {
    const page = mapPage();
    const [first, broken] = [mapPlace(), mapPlace({ lat: '' })];
    const heading = target({ matches: () => false, remove() { assert.fail('removed what is above the map'); } });
    first.previousElementSibling = heading;
    page.places = [first, broken];
    page.arrive();
    page.window.initMap();
    assert.deepStrictEqual(page.drawn, [first]);
    assert.deepStrictEqual([first.hidden, broken.hidden], [false, true]);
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
