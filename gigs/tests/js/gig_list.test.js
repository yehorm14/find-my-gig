const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');
const tick = () => new Promise(resolve => setTimeout(resolve, 2));

function target() {
    const listeners = {};
    return {
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
        dispatchEvent(event) { (listeners[event.type] || []).forEach(fn => fn(event)); },
    };
}

function part(id, text) {
    return Object.assign(target(), {
        id, text, attributes: {}, isConnected: true, focused: 0,
        get innerHTML() { return this.text; },
        get childNodes() { return [this.text]; },
        replaceChildren(node) { this.text = node; },
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; },
        focus() { this.focused++; },
    });
}

function load({ controls = [], address = ['/gigs/', ''], signedIn = '' } = {}) {
    const says = part('says', 'first');
    const list = part('gigs-list', 'first');
    const send = part('send-filters', '');
    const form = Object.assign(part('gig-filters', ''), { elements: controls, getAttribute: () => '/gigs/' });
    const parts = { says, 'gigs-list': list, 'send-filters': send, 'gig-filters': form };
    const requests = [];
    const messages = [];
    const location = {
        pathname: address[0], search: address[1], left: null, reloads: 0,
        assign(to) { this.left = to; }, reload() { this.reloads++; },
    };
    const window = Object.assign(target(), {
        location, history: { replaceState(state, title, to) { [location.pathname, location.search] = [to.split('?')[0], to.includes('?') ? '?' + to.split('?')[1] : '']; } },
    });
    const document = Object.assign(target(), {
        body: { className: signedIn }, activeElement: part('body', ''),
        getElementById: id => parts[id] || null,
        querySelectorAll: () => [says, list],
    });
    const ctx = vm.createContext({
        window, document, AbortController, URLSearchParams, Event,
        FormData: class {
            constructor(from) { this.entries = from.elements.filter(c => c.checked !== false).map(c => [c.name, c.value]); }
            [Symbol.iterator]() { return this.entries[Symbol.iterator](); }
        },
        DOMParser: class {
            parseFromString(html) {
                const [className, ...ids] = html.split('|');
                return { body: { className }, getElementById: id => (ids.includes(id) ? part(id, ids.at(-1)) : null) };
            }
        },
        fetch: (to, { signal }) => new Promise((resolve, reject) => {
            requests.push({ to, signal, fail: reject, answer: (text, ok = true) => resolve({ ok, status: ok ? 200 : 500, text: async () => text }) });
        }),
        showStatusMessage: (id, message, type) => messages.push([message, type]),
    });
    vm.runInContext(fs.readFileSync(path.join(jsDir, 'gig_list.js'), 'utf8'), ctx);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    const change = () => form.dispatchEvent(new Event('change'));
    return { says, list, send, form, requests, messages, location, window, document, change };
}

const page = text => `|says|gigs-list|${text}`;
const instrument = value => ({ name: 'instrument', value, checked: true });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a choice asks for its address without empty filters, and shows the answer', async () => {
    const urgent = { name: 'urgent', value: '1', checked: false };
    const gigs = load({ controls: [instrument('Keys/Synth'), { name: 'city', value: '' }, urgent, { name: 'sort', value: 'name' }], address: ['/', '?page=2'] });
    assert.ok(gigs.send.hidden);
    gigs.change();
    assert.strictEqual(gigs.requests[0].to, '/gigs/?instrument=Keys%2FSynth&sort=name');
    assert.strictEqual(gigs.list.attributes['aria-busy'], 'true');
    gigs.requests[0].answer(page('keys'));
    await tick();
    assert.strictEqual(gigs.says.text, 'keys');
    assert.strictEqual(gigs.list.text, 'keys');
    assert.ok(!('aria-busy' in gigs.list.attributes));
    assert.strictEqual(gigs.location.pathname + gigs.location.search, gigs.requests[0].to);
});

test('without any filter the address is plain', () => {
    const gigs = load({ controls: [instrument('')] });
    gigs.change();
    assert.strictEqual(gigs.requests[0].to, '/gigs/');
});

test('the last of a quick series wins in whatever order the answers arrive', async () => {
    for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2]]) {
        const radio = instrument('');
        const gigs = load({ controls: [radio] });
        for (const value of ['Bass', 'Drums', 'Guitar']) { radio.value = value; gigs.change(); }
        assert.deepStrictEqual(gigs.requests.map(request => request.signal.aborted), [true, true, false]);
        for (const index of order) { gigs.requests[index].answer(page(gigs.requests[index].to)); await tick(); }
        assert.strictEqual(gigs.list.text, '/gigs/?instrument=Guitar', String(order));
        assert.strictEqual(gigs.location.search, '?instrument=Guitar');
        assert.deepStrictEqual(gigs.messages, []);
    }
});

test('a failed request says so and puts the filters back to what is shown', async () => {
    const failures = {
        offline: request => request.fail(new TypeError('offline')),
        'server error': request => request.answer('', false),
        'another page': request => request.answer('|nothing'),
    };
    for (const [name, fail] of Object.entries(failures)) {
        const urgent = { name: 'urgent', value: '1', checked: false };
        const gigs = load({ controls: [urgent] });
        let restored = 0;
        gigs.form.addEventListener('filters-restored', () => { restored++; });
        urgent.checked = true;
        gigs.change();
        fail(gigs.requests[0]);
        await tick();
        assert.strictEqual(urgent.checked, false, name);
        assert.strictEqual(restored, 1);
        assert.deepStrictEqual([gigs.says.text, gigs.list.text], ['first', 'first']);
        assert.deepStrictEqual(gigs.messages, [['Could not load the gigs. Please try again.', 'error']]);
        assert.ok(!('aria-busy' in gigs.list.attributes));
        urgent.checked = true;
        gigs.change();
        gigs.requests[1].answer(page('urgent'));
        await tick();
        assert.strictEqual(gigs.list.text, 'urgent', 'and the next choice works');
    }
});

test('after applying, the list is loaded again on the same page, and never undoes a choice on its way', async () => {
    const radio = instrument('');
    const gigs = load({ controls: [radio], address: ['/gigs/', '?page=2'] });
    gigs.document.dispatchEvent(new Event('gig-changed'));
    assert.strictEqual(gigs.requests[0].to, '/gigs/?page=2');
    radio.value = 'Bass';
    gigs.change();
    gigs.document.dispatchEvent(new Event('gig-changed'));
    assert.strictEqual(gigs.requests[2].to, '/gigs/?instrument=Bass');
});

test('when the focused button is gone, the focus goes to the heading', async () => {
    const gigs = load();
    gigs.document.activeElement = Object.assign(part('action-7', ''), { isConnected: false });
    gigs.change();
    gigs.requests[0].answer(page('x'));
    await tick();
    assert.strictEqual(gigs.says.focused, 1);
});

test('someone signed out in the meantime gets the whole page', async () => {
    const gigs = load({ signedIn: 'user-logged-in' });
    gigs.change();
    gigs.requests[0].answer(page('x'));
    await tick();
    assert.strictEqual(gigs.location.left, '/gigs/');
    assert.strictEqual(gigs.list.text, 'first');
});

test('going back to an address with other filters loads it', async () => {
    const gigs = load({ controls: [instrument('Bass')] });
    gigs.window.dispatchEvent(new Event('popstate'));
    assert.strictEqual(gigs.location.reloads, 0);
    gigs.change();
    gigs.requests[0].answer(page('bass'));
    await tick();
    gigs.location.search = '';
    gigs.window.dispatchEvent(new Event('popstate'));
    assert.strictEqual(gigs.location.reloads, 1);
});

(async () => {
    let failed = 0;
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok -', name); }
        catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
    }
    process.exit(failed ? 1 : 0);
})();
