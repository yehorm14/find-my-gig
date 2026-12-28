// The page may only say "done" when the server confirmed it.
// Run with: node gigs/tests/js/honest_messages.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');

function element(classes = [], dataset = {}) {
    const set = new Set(classes);
    return {
        dataset, style: {}, value: '', textContent: '', disabled: false, removed: false, listeners: {},
        classList: {
            contains: c => set.has(c), add: c => set.add(c), remove: c => set.delete(c),
            toggle: c => (set.has(c) ? set.delete(c) : set.add(c)),
        },
        addEventListener(type, fn) { this.listeners[type] = fn; },
        remove() { this.removed = true; },
        closest() { return null; },
        querySelector() { return null; },
    };
}

function load(script, { byId = {}, bySelector = {}, fetch, clock = { setTimeout: () => 0, clearTimeout() {} } }) {
    const status = element();
    const sent = [];
    const location = { href: 'start', pathname: '/', search: '' };
    let ready;
    const ctx = vm.createContext({
        console, Promise, JSON, URL, FormData: class {}, ...clock, confirm: () => true, fetch, Event,
        window: { location },
        document: {
            cookie: '', body: element(['user-logged-in']),
            addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') ready = fn; },
            dispatchEvent: event => sent.push(event.type),
            getElementById: id => (id === 'status-message' || id === 'gig-detail-status' ? status : byId[id] || null),
            querySelector: () => null,
            querySelectorAll: sel => bySelector[sel] || [],
            createElement: () => element(),
        },
    });
    for (const file of ['utils.js', 'media_state.js', script]) {
        vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    }
    ready();
    return { status, location, sent, say: ctx.showStatusMessage };
}

const tick = () => new Promise(r => setTimeout(r, 5));
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const answer = (code, body) => () => Promise.resolve({ ok: code < 400, status: code, json: () => Promise.resolve(body) });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

function withdraw(fetch) {
    const card = element();
    const btn = element([], { gigId: '1' });
    btn.closest = () => card;
    const page = load('dashboard.js', { bySelector: { '.withdraw-application-btn': [btn] }, fetch });
    btn.listeners.click.call(btn);
    return { ...page, card };
}

function deleteListing(fetch) {
    const card = element();
    const btn = element(['delete-listing-btn'], { listingId: '1' });
    btn.closest = () => card;
    const list = element();
    const page = load('dashboard.js', { byId: { 'my-listings-list': list }, fetch });
    list.listeners.click({ target: btn });
    return { ...page, card };
}

function deleteAccount(fetch) {
    const btn = element();
    const page = load('dashboard.js', { byId: { 'delete-account-btn': btn }, fetch });
    btn.listeners.click({ preventDefault() {} });
    return page;
}

for (const [name, act] of [['withdraw', withdraw], ['delete listing', deleteListing]]) {
    test(`${name}: the card goes only after the server confirms`, async () => {
        const done = act(answer(200, { success: true }));
        await tick();
        assert.ok(done.card.removed);
        assert.strictEqual(done.status.className, 'status-success');
    });
    for (const [kind, fetch] of [['offline', offline], ['refused', answer(403, { success: false, error: 'x' })]]) {
        test(`${name}: ${kind} keeps the card and shows an error`, async () => {
            const page = act(fetch);
            await tick();
            assert.ok(!page.card.removed);
            assert.strictEqual(page.status.className, 'status-error');
        });
    }
}

for (const [kind, fetch] of [['offline', offline], ['refused', answer(500, { success: false })]]) {
    test(`delete account: ${kind} stays on the page and shows an error`, async () => {
        const page = deleteAccount(fetch);
        await tick();
        assert.strictEqual(page.location.href, 'start');
        assert.strictEqual(page.status.className, 'status-error');
    });
}

function postGig(fetch) {
    const byId = {};
    for (const id of ['listing-title', 'gig-position', 'gig-date', 'gig-description', 'gig-location']) {
        byId[id] = element();
        byId[id].value = 'x';
    }
    const btn = byId['create-gig-btn'] = element();
    const page = load('dashboard.js', { byId, fetch });
    // A disabled button gets no clicks in a browser.
    const click = () => { if (!btn.disabled) btn.listeners.click.call(btn); };
    return { ...page, btn, click };
}

test('post gig: a double click sends one request', async () => {
    let sent = 0;
    const page = postGig(() => { sent++; return answer(200, { success: true })(); });
    page.click(); page.click();
    await tick();
    page.click();
    assert.strictEqual(sent, 1);
});

test('post gig: a refusal shows the reason and can be tried again', async () => {
    const page = postGig(answer(400, { success: false, error: 'invalid_data', message: 'The date cannot be in the past.' }));
    page.click();
    await tick();
    assert.strictEqual(page.status.textContent, 'The date cannot be in the past.');
    assert.strictEqual(page.btn.disabled, false);
});

test('post gig: a lost reply warns that the gig may exist', async () => {
    const page = postGig(offline);
    page.click();
    await tick();
    assert.match(page.status.textContent, /may have been posted/);
    assert.strictEqual(page.btn.disabled, false);
});

test('a message that follows another gets its full time', () => {
    const waiting = new Map();
    let started = 0;
    const clock = {
        setTimeout: fn => { waiting.set(++started, fn); return started; },
        clearTimeout: id => { waiting.delete(id); },
    };
    const page = load('gigs.js', { clock });
    page.say('status-message', 'first', 'success');
    page.say('gig-detail-status', 'elsewhere', 'success');
    page.say('status-message', 'second', 'success');
    assert.deepStrictEqual([...waiting.keys()], [2, 3]);
    assert.strictEqual(page.status.textContent, 'second');
    waiting.get(3)();
    assert.strictEqual(page.status.textContent, '');
});

function applyFromList(fetch) {
    const btn = element(['apply-btn'], { gigId: '1' });
    btn.closest = selector => (btn.classList.contains(selector.slice(1)) ? btn : null);
    const list = element();
    const page = load('gigs.js', { byId: { 'gigs-list': list }, fetch });
    return { ...page, btn, click: () => list.listeners.click({ target: btn }) };
}

test('gig list: a confirmed application changes the button and loads the list again', async () => {
    let requests = 0;
    const page = applyFromList(() => { requests++; return answer(200, { success: true })(); });
    page.click(); page.click();
    await tick();
    assert.strictEqual(requests, 1);
    assert.strictEqual(page.btn.textContent, 'Withdraw');
    assert.deepStrictEqual(page.sent, ['gig-changed']);
});

for (const [kind, fetch] of [['offline', offline], ['refused', answer(400, { success: false, error: 'x' })]]) {
    test(`gig list: ${kind} keeps the button and can be tried again`, async () => {
        const page = applyFromList(fetch);
        page.click();
        await tick();
        assert.ok(page.btn.classList.contains('apply-btn'));
        assert.strictEqual(page.status.className, 'status-error');
        assert.deepStrictEqual(page.sent, []);
        assert.ok(!page.btn.dataset.sending);
    });
}

test('gig page: applying does not reveal the review button', async () => {
    const apply = element([], { gigId: '1', applied: 'false' });
    const review = element(['d-none']);
    const page = load('gigs.js', {
        byId: { 'gig-detail-apply-btn': apply, 'gig-detail-review-btn': review }, fetch: answer(200, { success: true }),
    });
    apply.listeners.click.call(apply);
    await tick();
    assert.strictEqual(page.status.className, 'status-success');
    assert.ok(review.classList.contains('d-none'));
});

(async () => {
    let failed = 0;
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok -', name); }
        catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
    }
    process.exit(failed ? 1 : 0);
})();
