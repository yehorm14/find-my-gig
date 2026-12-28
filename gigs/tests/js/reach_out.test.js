const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { run, tick, target } = require('./fake_list_page.js');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');
const success = { status: 200, json: async () => ({ success: true }) };
const refusal = { status: 400, json: async () => ({ success: false, error: 'You have already reached out to this musician.' }) };

function profile(page, id, name) {
    const article = { dataset: { itemId: id } };
    const make = (elementId, more) => {
        const made = target({ id: elementId, page, hidden: false, ...more });
        made.closest = selector => ({
            '[data-item-id]': article, ['#' + elementId]: made, '.detail a, .detail button': made.isButton ? made : null,
        })[selector] || null;
        return made;
    };
    const form = make('reach-out-form', { hidden: true, dataset: { name, maxLength: '10' } });
    const parts = [form, make('reach-out', { isButton: true }), make('reach-out-message', { value: '', form }),
        make('reach-out-error', { hidden: true }), make('reach-out-cancel', { isButton: true }),
        make('reach-out-send', { isButton: true, dataset: { url: `/musicians/${id}/send-interest/` } })];
    return Object.fromEntries(parts.map(part => [part.id, part]));
}

function open(reply = async () => success) {
    const page = { requests: [], messages: [], changed: 0, now: 10000 };
    const listeners = {};
    const send = (type, clicked) => {
        const event = { type, target: clicked, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
        for (const listener of listeners[type] || []) if (!event.stopped) listener(event);
        return event;
    };
    page.document = {
        activeElement: null, cookie: '',
        addEventListener: (type, listener) => { (listeners[type] ||= []).push(listener); },
        dispatchEvent: () => { page.changed++; },
        getElementById: id => page.parts[id] || null,
        querySelectorAll: () => Object.values(page.parts).filter(part => part.dataset.sending),
    };
    const ctx = vm.createContext({
        document: page.document, performance: { now: () => page.now }, CustomEvent, setTimeout, clearTimeout, window: { location: {} },
        fetch: (to, request) => { page.requests.push([to, request.method, request.body]); return reply(); },
    });
    for (const file of ['utils.js', 'changes.js', 'reach_out.js']) vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    ctx.showMessage = (...message) => page.messages.push(message);
    page.show = (id, name) => { page.parts = profile(page, id, name); };
    page.press = (id, pause = 700) => {
        page.now += pause;
        const press = send('click', page.parts[id]);
        if (id === 'reach-out-send' && !press.prevented) send('submit', page.parts['reach-out-form']);
    };
    page.pressDown = target => send('mousedown', target);
    page.write = words => { page.parts['reach-out-message'].value = words; send('input', page.parts['reach-out-message']); };
    page.loaded = ctx.endChanges;
    page.show('1', 'ann');
    return page;
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the button makes way for the form, and Cancel brings it back', () => {
    const page = open();
    page.press('reach-out');
    assert.deepStrictEqual([page.parts['reach-out'].hidden, page.parts['reach-out-form'].hidden], [true, false]);
    assert.strictEqual(page.document.activeElement.id, 'reach-out-message');
    page.press('reach-out-cancel', 100);
    assert.ok(!page.parts['reach-out-form'].hidden, 'the second half of a double press does not close it');
    page.press('reach-out-cancel');
    assert.ok(page.parts['reach-out-form'].hidden);
    assert.strictEqual(page.document.activeElement.id, 'reach-out');
});

test('the second half of a double press on the button leaves the focus in the message', () => {
    const page = open();
    const beside = { id: '', closest: selector => (selector === '.acts' ? {} : null) };
    page.press('reach-out');
    page.now += 100;
    assert.ok(page.pressDown(beside).prevented);
    assert.ok(!page.pressDown({ ...beside, id: 'reach-out-message' }).prevented);
    page.now += 700;
    assert.ok(!page.pressDown(beside).prevented);
});

test('a message is sent once, however often the button is pressed', async () => {
    const page = open();
    page.press('reach-out');
    page.write('  Hello ');
    page.press('reach-out-send'); page.press('reach-out-send', 100); page.press('reach-out-send');
    await tick();
    page.press('reach-out-send');
    assert.deepStrictEqual(page.requests, [['/musicians/1/send-interest/', 'POST', '{"message":"Hello"}']]);
    assert.deepStrictEqual(page.messages, [['Message sent to ann.', 'success']]);
    assert.strictEqual(page.changed, 1);
});

test('a refusal is a sentence, and the page is loaded again to show why', async () => {
    const page = open(async () => refusal);
    page.press('reach-out');
    page.write('Hello');
    page.press('reach-out-send');
    await tick();
    assert.deepStrictEqual(page.messages, [['You have already reached out to this musician.', 'error']]);
    assert.strictEqual(page.changed, 1);
});

test('an empty or long message is not sent, the reason is next to the field', () => {
    for (const [words, problem] of [['', 'Write a message first.'], ['  \n', 'Write a message first.'], ['x'.repeat(11), 'Your message has 11 characters. Up to 10 fit.']]) {
        const page = open();
        page.press('reach-out');
        page.write(words);
        page.press('reach-out-send');
        assert.deepStrictEqual([page.requests.length, page.parts['reach-out-error'].textContent], [0, problem]);
        assert.strictEqual(page.parts['reach-out-message'].attributes['aria-invalid'], 'true');
        page.write('Hello');
        assert.ok(page.parts['reach-out-error'].hidden && !('aria-invalid' in page.parts['reach-out-message'].attributes));
    }
});

test('length is counted in characters as the server does', () => {
    const page = open();
    page.press('reach-out');
    page.write('\u{1F3B8}'.repeat(10));
    page.press('reach-out-send');
    assert.strictEqual(page.requests.length, 1);
});

test('what was written stays with its musician when another one is opened', () => {
    const page = open();
    page.press('reach-out');
    page.write('For Ann');
    page.show('2', 'bob');
    page.press('reach-out');
    assert.strictEqual(page.parts['reach-out-message'].value, '');
    page.show('1', 'ann');
    page.press('reach-out');
    assert.strictEqual(page.parts['reach-out-message'].value, 'For Ann');
});

run(tests);
