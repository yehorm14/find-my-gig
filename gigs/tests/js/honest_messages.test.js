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

function load(script, { byId = {}, bySelector = {}, openDialogArea = null, confirm = () => true, fetch, clock = { setTimeout: () => 0, clearTimeout() {} } }) {
    const status = element();
    const sent = [];
    const listeners = { click: [], keydown: [], capture: [] };
    let now = 10000;
    const location = { href: 'start', pathname: '/', search: '' };
    let ready = () => {};
    const ctx = vm.createContext({
        console, Promise, JSON, URL, FormData: class {}, ...clock, confirm, fetch, CustomEvent,
        window: { location },
        performance: { now: () => now },
        document: {
            cookie: '', body: element(['user-logged-in']),
            addEventListener: (type, fn, isCapture) => {
                if (type === 'DOMContentLoaded') ready = fn;
                else listeners[isCapture ? 'capture' : type]?.push(fn);
            },
            dispatchEvent: event => sent.push([event.type, event.detail]),
            getElementById: id => (id === 'status-message' ? status : byId[id] || null),
            querySelector: selector => (selector === 'dialog[open] .messages > [id]' ? openDialogArea : null),
            querySelectorAll: sel => bySelector[sel] || [],
            createElement: () => element(),
        },
    });
    for (const file of ['utils.js', 'media_state.js', 'changes.js', script]) {
        vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    }
    ready();
    const send = (fns, event) => {
        Object.assign(event, { preventDefault() { event.prevented = true; }, stopPropagation() { event.stopped = true; }, prevented: false });
        for (const fn of fns) if (!event.stopped) fn(event);
        return event;
    };
    return {
        status, location, sent,
        click: clicked => send([...listeners.capture, ...listeners.click], { target: clicked }),
        keydown: event => send(listeners.keydown, event),
        updated: () => ctx.endChanges(),
        wait: milliseconds => { now += milliseconds; },
        say: ctx.showStatusMessage, clear: ctx.clearStatusMessages, sentence: ctx.failureMessage,
    };
}

const tick = () => new Promise(r => setTimeout(r, 5));
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const answer = (code, body) => () => Promise.resolve({ ok: code < 400, status: code, json: () => Promise.resolve(body) });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

function deleteAccount(fetch) {
    const btn = element();
    const page = load('dashboard.js', { byId: { 'delete-account-btn': btn }, fetch });
    btn.listeners.click({ preventDefault() {} });
    return page;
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

test('a success stays for six seconds, and a message that follows another gets its full time', () => {
    const waiting = new Map();
    let started = 0;
    const clock = {
        setTimeout: (fn, wait) => { assert.strictEqual(wait, 6000); waiting.set(++started, fn); return started; },
        clearTimeout: id => { waiting.delete(id); },
    };
    const page = load('gigs.js', { clock, byId: { 'sheet-message': element() } });
    page.say('status-message', 'first', 'success');
    page.say('sheet-message', 'elsewhere', 'success');
    page.say('status-message', 'second', 'success');
    assert.deepStrictEqual([...waiting.keys()], [2, 3]);
    assert.strictEqual(page.status.textContent, 'second');
    waiting.get(3)();
    assert.strictEqual(page.status.textContent, '');
});

test('an error stays until the next message or the next action', () => {
    const waiting = [];
    const page = load('gigs.js', { clock: { setTimeout: fn => waiting.push(fn), clearTimeout() {} } });
    page.say('status-message', 'broken', 'error');
    assert.strictEqual(waiting.length, 0);
    assert.strictEqual(page.status.textContent, 'broken');
    page.clear();
    assert.strictEqual(page.status.textContent, '');
    assert.strictEqual(page.status.style.display, 'none');
});

test('no code is ever shown as a message', () => {
    const { sentence } = load('gigs.js', {});
    const codes = ['not_found', 'already_applied', 'deadline_passed', 'not_a_musician', 'own_gig', 'not_a_band', 'demo_read_only',
        'message_too_long', 'invalid_json', 'invalid_request', 'Invalid request', 'constructor', 'Something went wrong (500)', '', undefined];
    for (const code of codes) assert.match(sentence({ success: false, error: code }), /^[A-Z][^_()]* [^_()]*\.$/, String(code));
    assert.strictEqual(sentence({ error: 'demo_read_only', message: 'From the server.' }), 'From the server.');
    assert.strictEqual(sentence({ error: 'Message cannot be empty.' }), 'Message cannot be empty.');
});

function gigControl(id, dataset = {}, gigId = '1', group = '') {
    const control = element([], dataset);
    const matches = { '[data-item-id]': { dataset: { itemId: gigId } }, '.detail a, .detail button': control, '.detail button': control };
    if (dataset.gigAction) matches['[data-gig-action]'] = control;
    if (dataset.done) matches['[data-done]'] = control;
    if (group) matches['[data-one-change]'] = { dataset: { oneChange: group } };
    return Object.assign(control, { id, closest: selector => matches[selector] || null });
}

const actionButton = (action, gigId = '1') => gigControl(
    ['save', 'unsave'].includes(action) ? 'gig-save' : 'gig-apply', { gigAction: action, url: `/gigs/${gigId}/${action}/`, ...(action === 'withdraw' && { question: 'Withdraw from “Gig”?' }) }, gigId);

const gigButton = (action, fetch, more) => pageWith(actionButton(action), fetch, more);

function pageWith(button, fetch, more = {}) {
    const requests = [];
    const sending = [button];
    const page = load('gigs.js', {
        fetch: (...request) => { requests.push(request); return fetch(); },
        bySelector: { '[data-sending]': sending }, ...more,
    });
    const press = (pressed = button) => { sending.push(pressed); return page.click(pressed); };
    return { ...page, button, requests, press, to: () => requests.map(([to]) => to) };
}

for (const [action, words, opposite] of [['apply', 'Application submitted!', 'withdraw'], ['withdraw', 'Application withdrawn.', 'apply'],
    ['save', 'Gig saved!', 'unsave'], ['unsave', 'Removed from saved.', 'save']]) {
    test(`${action}: one request to the address of the button, then the page is asked to load again`, async () => {
        const page = gigButton(action, answer(200, { success: true }));
        page.press(); page.press();
        await tick();
        page.wait(5000);
        page.press();
        assert.deepStrictEqual(page.requests.map(([to, { method }]) => [to, method]), [[`/gigs/1/${action}/`, 'POST']]);
        assert.deepStrictEqual([page.status.className, page.status.textContent], ['status-success', words]);
        assert.strictEqual(page.sent.length, 1);
        assert.strictEqual(page.sent[0][0], 'details-changed');
        assert.match(page.sent[0][1].failure, /saved, but/);
    });

    test(`${action}: quick presses on the button that takes its place count for nothing, a later one counts`, async () => {
        for (const answerTime of [0, 80, 3000]) {
            let asked = 0;
            const page = gigButton(action, answer(200, { success: true }), { confirm: () => { asked++; return true; } });
            page.press();
            await tick();
            page.wait(answerTime);
            page.updated();
            const fresh = actionButton(opposite);
            const before = asked;
            for (const pause of [20, 200, 300, 400]) {
                page.wait(pause);
                const press = page.press(fresh);
                assert.ok(press.prevented && press.stopped, `${pause} ms`);
            }
            assert.deepStrictEqual([page.requests.length, asked], [1, before]);
            page.wait(700);
            page.press(fresh);
            assert.deepStrictEqual(page.to(), [`/gigs/1/${action}/`, `/gigs/1/${opposite}/`]);
        }
    });
}

test('a quick press on something else in the details is dropped too, but does not make the wait longer', async () => {
    const page = gigButton('withdraw', answer(200, { success: true }));
    page.press();
    await tick();
    page.updated();
    page.wait(400);
    assert.ok(page.press(gigControl('')).prevented, 'a link that moved under the finger');
    page.wait(300);
    assert.ok(!page.press(actionButton('save')).prevented);
    assert.strictEqual(page.requests.length, 2);
});

test('while one change is on its way another button and another gig can be used, the same button cannot', async () => {
    const page = gigButton('save', () => new Promise(() => {}));
    page.press();
    page.wait(700);
    page.press(actionButton('save'));
    page.wait(700);
    page.press(actionButton('apply'));
    page.wait(700);
    page.press(actionButton('save', '2'));
    assert.deepStrictEqual(page.to(), ['/gigs/1/save/', '/gigs/1/apply/', '/gigs/2/save/']);
    page.updated();
    page.wait(700);
    page.press(actionButton('save'));
    assert.strictEqual(page.requests.length, 3, 'an update of the page for another reason does not unlock it');
});

test('a key that is held down presses a button once', () => {
    const page = gigButton('save', offline);
    const held = more => page.keydown({ key: 'Enter', target: page.button, ...more }).prevented;
    assert.deepStrictEqual([held({ repeat: false }), held({ repeat: true }), held({ repeat: true, key: 'Tab' })], [false, true, false]);
});

test('a second press that waited behind the question does not ask it again', async () => {
    let asked = 0;
    const page = gigButton('withdraw', offline, { confirm: () => { asked++; page.wait(4000); return false; } });
    page.press();
    page.wait(5);
    page.press();
    assert.strictEqual(asked, 1);
    page.wait(700);
    page.press();
    assert.deepStrictEqual([asked, page.requests.length], [2, 0]);
});

const applicantButton = (action, id) => gigControl(
    `${action}-${id}`, { done: `You did ${action} ${id}.`, url: `/${id}/${action}/` }, '7', `application-${id}`);

test('accept and decline say what was done and never answer for the next applicant', async () => {
    const page = pageWith(applicantButton('accept', 1), answer(200, { success: true }));
    page.press();
    await tick();
    assert.strictEqual(page.status.textContent, 'You did accept 1.');
    page.updated();
    for (const next of [applicantButton('accept', 2), applicantButton('decline', 2), applicantButton('decline', 1)]) {
        page.wait(150);
        assert.ok(page.press(next).prevented);
    }
    page.wait(700);
    page.press(applicantButton('accept', 2));
    assert.deepStrictEqual(page.to(), ['/1/accept/', '/2/accept/']);
});

test('while accept is on its way decline for the same applicant waits, other applicants do not', () => {
    const page = pageWith(applicantButton('accept', 1), () => new Promise(() => {}));
    page.press();
    page.wait(700);
    page.press(applicantButton('decline', 1));
    page.wait(700);
    page.press(applicantButton('decline', 2));
    assert.deepStrictEqual(page.to(), ['/1/accept/', '/2/decline/']);
});

test('a delete asks its question first, and a no sends nothing', async () => {
    for (const yes of [false, true]) {
        const asked = [];
        const button = gigControl('gig-delete', { done: 'Gig deleted.', question: 'Delete “Gig”?', removes: '', url: '/delete/' }, '7');
        const page = pageWith(button, answer(200, { success: true }), { confirm: words => { asked.push(words); return yes; } });
        page.press();
        await tick();
        assert.deepStrictEqual([asked, page.to()], [['Delete “Gig”?'], yes ? ['/delete/'] : []]);
        assert.strictEqual(page.status.textContent, '', 'the page says it when the gig is no longer shown');
        assert.deepStrictEqual(page.sent.map(([, { removed }]) => ({ ...removed })), yes ? [{ item: '7', done: 'Gig deleted.' }] : []);
    }
});

test('a delete that is refused or lost never says that it was done', async () => {
    for (const [fetch, words] of [[answer(404, { success: false, error: 'not_found' }), 'This is no longer there. It may have been removed.'],
        [answer(403, { success: false, error: 'demo_read_only', message: 'This is a read-only demo.' }), 'This is a read-only demo.'],
        [offline, 'Could not reach the site. Reload the page to see whether this was saved.']]) {
        const page = pageWith(gigControl('gig-delete', { done: 'Gig deleted.', removes: '', url: '/delete/' }, '7'), fetch);
        page.press();
        await tick();
        assert.deepStrictEqual([page.status.className, page.status.textContent], ['status-error', words]);
        assert.ok(page.sent.every(([, detail]) => !detail.removed));
    }
});

test('a refusal is a sentence, loads the page again and can be tried again', async () => {
    const page = gigButton('apply', answer(400, { success: false, error: 'already_applied' }));
    page.press();
    await tick();
    assert.deepStrictEqual([page.status.className, page.status.textContent], ['status-error', 'You have already applied for this gig.']);
    assert.deepStrictEqual(page.sent.map(([type, detail]) => [type, detail.failure]), [['details-changed', '']]);
    page.updated();
    assert.ok(!page.button.dataset.sending);
    page.wait(700);
    page.press();
    assert.strictEqual(page.requests.length, 2);
});

test('a lost reply does not claim that anything was saved or refused', async () => {
    const page = gigButton('save', offline);
    page.press();
    assert.ok(page.button.dataset.sending);
    await tick();
    assert.match(page.status.textContent, /Could not reach the site/);
    assert.deepStrictEqual(page.sent, []);
    assert.ok(!page.button.dataset.sending);
    page.wait(700);
    page.press();
    assert.strictEqual(page.requests.length, 2);
});

test('an ended session goes to sign in and says nothing', async () => {
    const page = gigButton('apply', answer(401, { success: false, error: 'login_required' }));
    page.press();
    await tick();
    assert.match(page.location.href, /^\/login\/\?next=/);
    assert.strictEqual(page.status.textContent, '');
});

test('a message goes to the open dialog, because the page behind it is not read aloud', async () => {
    const area = Object.assign(element(), { id: 'sheet-message' });
    const page = gigButton('save', answer(200, { success: true }), { openDialogArea: area, byId: { 'sheet-message': area } });
    page.press();
    await tick();
    assert.strictEqual(area.textContent, 'Gig saved!');
    assert.strictEqual(page.status.textContent, '');
});

(async () => {
    let failed = 0;
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok -', name); }
        catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
    }
    process.exit(failed ? 1 : 0);
})();
