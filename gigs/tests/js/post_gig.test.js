const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { run, tick, target } = require('./fake_list_page.js');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');
const typed = { title: ' Drummer ', req_instruments: 'Drums', date: '2027-03-31', venue: 'SWG3', city: 'Glasgow', description: 'Weekly' };
const reply = (status, body) => () => Promise.resolve({ status, json: async () => body });
const posted = reply(200, { success: true });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

function open(fetch, values = {}) {
    const page = { requests: [], timers: new Map(), now: 0, limit: null };
    const byId = {};
    const document = page.document = target({ cookie: 'csrftoken=abc', activeElement: null, querySelector: () => null, getElementById: id => byId[id] || null });
    const make = (id, more) => (byId[id] = Object.assign(target({ id, page, ...more }), {
        getAttribute(name) { return this.attributes[name] ?? null; }, getClientRects: () => [{}],
    }));
    const fields = Object.entries({ ...typed, ...values }).map(([name, value]) => {
        make(`id_${name}_error`, { hidden: true });
        return make(`id_${name}`, { name, value, dataset: { required: `Missing ${name}.` }, maxLength: 50 });
    });
    make('id_title_helptext');
    make('post-gig-progress');
    make('status-message');
    const button = target({ page });
    const form = make('post-gig', {
        dataset: { url: '/create/', done: '/my-gigs/' }, elements: Object.assign([...fields], { title: fields[0] }),
        querySelector: () => button, reset() { fields.forEach(field => { field.value = ''; }); },
    });
    page.window = target({ location: { href: 'here', pathname: '/create-gig/', search: '' } });
    const ctx = vm.createContext({
        document, window: page.window, Promise, Error, performance: { now: () => page.now },
        AbortSignal: { timeout: time => { page.limit = time; return 'the limit'; } },
        FormData: class {
            constructor(from) { this.entries = new Map([['csrfmiddlewaretoken', 'abc'], ...from.elements.map(field => [field.name, field.value])]); }
            delete(name) { this.entries.delete(name); }
            [Symbol.iterator]() { return this.entries[Symbol.iterator](); }
        },
        setTimeout: (fn, time, ...more) => { page.timers.set(page.timers.size + 1, { due: page.now + time, act: () => fn(...more) }); return page.timers.size; },
        clearTimeout: id => { page.timers.delete(id); },
        fetch: (to, request) => { page.requests.push([to, request]); return fetch(); },
    });
    for (const file of ['utils.js', 'fields.js', 'send_once.js', 'post_gig.js']) vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    document.fire('DOMContentLoaded');
    const text = id => byId[id].textContent;
    return Object.assign(page, {
        form, button, byId, press: () => form.fire('submit'), isSending: () => 'sending' in button.dataset,
        message: () => text('status-message'), progress: () => text('post-gig-progress'), length: () => text('id_title_helptext'),
        kept: () => fields.map(field => field.value),
        wait(time) {
            page.now += time;
            for (const [id, { due, act }] of page.timers) if (due <= page.now) { page.timers.delete(id); act(); }
        },
    });
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a gig is sent with every field, then My gigs opens', async () => {
    const page = open(posted);
    assert.ok(page.press().prevented);
    assert.match(page.progress(), /Posting your gig/);
    assert.ok(page.isSending());
    await tick();
    const [[to, { method, headers, body, signal }]] = page.requests;
    assert.deepStrictEqual([to, method, headers['X-CSRFToken'], signal], ['/create/', 'POST', 'abc', 'the limit']);
    assert.deepStrictEqual(JSON.parse(body), typed);
    assert.strictEqual(page.window.location.href, '/my-gigs/');
    assert.match(page.progress(), /is posted/);
});

test('quick presses and later ones send one request until the answer is there', async () => {
    const page = open(() => new Promise(() => {}));
    page.press(); page.press();
    assert.strictEqual(page.message(), '');
    page.wait(5000);
    page.press();
    assert.match(page.message(), /still being sent/);
    assert.strictEqual(page.requests.length, 1);
});

test('after posting, the form is empty and cannot post the same gig again, also when the next page is stopped', async () => {
    const page = open(posted);
    page.press();
    await tick();
    page.press();
    assert.ok(page.byId.id_title_error.hidden);
    page.wait(8000);
    page.press();
    assert.strictEqual(page.requests.length, 1);
    assert.strictEqual(page.byId.id_title_error.textContent, 'Missing title.');
    assert.ok(!page.isSending());
});

test('missing fields are named without asking the server', () => {
    const page = open(posted, { req_instruments: '', city: '  ' });
    page.press();
    assert.strictEqual(page.requests.length, 0);
    assert.strictEqual(page.byId.id_req_instruments_error.textContent, 'Missing req_instruments.');
    assert.strictEqual(page.byId.id_city_error.textContent, 'Missing city.');
    assert.strictEqual(page.document.activeElement, page.byId.id_req_instruments);
});

test('a refusal is shown next to its fields, the first gets the focus and the text stays', async () => {
    const page = open(reply(400, { success: false, error: 'invalid_data', message: 'x', errors: { city: ['Only the city.'], date: ['Choose today or later.'] } }));
    page.press();
    await tick();
    assert.strictEqual(page.byId.id_date_error.textContent, 'Choose today or later.');
    assert.strictEqual(page.byId.id_city_error.textContent, 'Only the city.');
    assert.strictEqual(page.document.activeElement, page.byId.id_date);
    assert.deepStrictEqual([page.kept(), page.progress(), page.isSending(), page.message()], [Object.values(typed), '', false, '']);
    page.press();
    assert.strictEqual(page.requests.length, 2);
});

test('the demo and other refusals are a sentence', async () => {
    for (const [answer, words] of [[{ error: 'demo_read_only', message: 'Not saved.' }, 'Not saved.'], [{ error: 'not_a_band' }, 'Only bands can do this.'],
        [{ error: 'invalid_json' }, 'Something went wrong. Please try again.']]) {
        const page = open(reply(403, { success: false, ...answer }));
        page.press();
        await tick();
        assert.deepStrictEqual([page.message(), page.kept(), page.isSending()], [words, Object.values(typed), false]);
    }
});

test('without a clear answer the person is told to look first, and can send again', async () => {
    for (const fetch of [offline, reply(500, {}), reply(504, {})]) {
        const page = open(fetch);
        page.press();
        await tick();
        assert.match(page.message(), /could not confirm.*Look in My gigs/);
        assert.deepStrictEqual([page.kept(), page.progress(), page.isSending(), page.limit], [Object.values(typed), '', false, 30000]);
        page.press();
        assert.strictEqual(page.requests.length, 2);
    }
});

test('an ended session leads to sign in and back', async () => {
    const page = open(reply(401, {}));
    page.press();
    await tick();
    assert.strictEqual(page.window.location.href, '/login/?next=%2Fcreate-gig%2F');
    assert.strictEqual(page.message(), '');
});

test('the length of the title is counted while typing', () => {
    const page = open(posted, { title: 'Bass' });
    assert.strictEqual(page.length(), '4 of 50');
    page.byId.id_title.value = 'Bassist';
    page.byId.id_title.fire('input');
    assert.strictEqual(page.length(), '7 of 50');
});

run(tests);
