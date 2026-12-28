const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');

function target() {
    const listeners = {};
    return {
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
        fire(type, event = {}) {
            const sent = { type, prevented: false, preventDefault() { this.prevented = true; }, ...event };
            (listeners[type] || []).forEach(fn => fn(sent));
            return sent;
        },
    };
}

function load({ navigation = 'navigate', historyLength = 2, radios = [], reloadOnReturn = true, openPopover = false } = {}) {
    const document = Object.assign(target(), {
        activeElement: null,
        body: { hasAttribute: name => name === 'data-reload-on-return' && reloadOnReturn },
    });
    const clock = { now: 10000 };
    const element = (attributes = {}) => Object.assign(target(), {
        attributes, visible: true, tabIndex: 0,
        removeAttribute(name) { delete this.attributes[name]; },
        toggleAttribute(name, on) { if (on) this.attributes[name] = ''; else delete this.attributes[name]; },
        focus() { document.activeElement = this; },
        getClientRects() { return this.visible ? [{}] : []; },
    });
    const button = element({ popovertarget: 'menu' });
    const close = element();
    const links = [element(), element()];
    const signOut = element();
    const choices = radios.map(radio => Object.assign(element(), { type: 'radio', form: null, checked: false }, radio));
    const back = element();
    const menu = Object.assign(element({ popover: '' }), {
        open: false, popover: 'auto',
        matches(selector) { return selector === ':popover-open' && openPopover && 'popover' in this.attributes; },
        showModal() { this.open = true; close.focus(); },
        close() { this.open = false; this.fire('close'); },
        querySelectorAll: selector => (selector === '[data-close]' ? [close] : [close, ...choices, ...links, signOut]),
        getBoundingClientRect: () => ({ left: 1000, right: 1400, top: 0, bottom: 800 }),
    });
    const window = Object.assign(target(), {
        scrollY: 0,
        location: { reloads: 0, reload() { this.reloads++; } },
        history: { length: historyLength, went: 0, back() { this.went++; } },
    });
    Object.assign(document, {
        getElementById: id => ({ 'menu-button': button, menu })[id] || null,
        querySelectorAll: selector => (selector === '[data-go-back]' ? [back] : []),
    });
    const ctx = vm.createContext({
        console, window, document,
        performance: { now: () => clock.now, getEntriesByType: () => [{ type: navigation }] },
    });
    for (const file of ['modal.js', 'menu.js', 'history.js']) {
        vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    }
    document.fire('DOMContentLoaded');
    const press = (key, shiftKey = false, more = {}) => document.fire('keydown', { key, shiftKey, ...more });
    const scrollTo = y => { window.scrollY = y; window.fire('scroll'); };
    return { document, window, button, menu, close, links, choices, signOut, back, press, scrollTo, clock };
}

const inside = { clientX: 1200, clientY: 300 };
const outside = { clientX: 200, clientY: 300 };

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the script takes over from the browser fallback', () => {
    const page = load();
    assert.ok(!('popovertarget' in page.button.attributes));
    assert.ok(!('popover' in page.menu.attributes));
});

test('a menu opened before the script arrived stays open, and is a dialog from then on', () => {
    const page = load({ openPopover: true });
    assert.ok(page.menu.open);
    page.menu.close();
    assert.strictEqual(page.document.activeElement, page.button);
});

test('the button opens the menu, the close button closes it, and focus returns', () => {
    const page = load();
    page.button.fire('click');
    assert.ok(page.menu.open);
    assert.strictEqual(page.document.activeElement, page.close);
    page.close.fire('click');
    assert.ok(!page.menu.open);
    assert.strictEqual(page.document.activeElement, page.button);
});

test('focus returns to the button when the browser closes the menu, as Escape does', () => {
    const page = load();
    page.button.fire('click');
    page.menu.close();
    assert.strictEqual(page.document.activeElement, page.button);
});

test('Tab goes round inside the open menu', () => {
    const page = load();
    page.button.fire('click');
    page.signOut.focus();
    assert.ok(page.press('Tab').prevented);
    assert.strictEqual(page.document.activeElement, page.close);
    assert.ok(page.press('Tab', true).prevented);
    assert.strictEqual(page.document.activeElement, page.signOut);
});

function tabOrder(page, presses, shiftKey = false) {
    const order = [];
    for (let i = 0; i < presses; i++) {
        assert.ok(page.press('Tab', shiftKey).prevented);
        order.push(page.document.activeElement);
    }
    return order;
}

test('every Tab moves the focus itself, because Safari skips links', () => {
    const page = load();
    page.button.fire('click');
    assert.deepStrictEqual(tabOrder(page, 4), [...page.links, page.signOut, page.close]);
    assert.deepStrictEqual(tabOrder(page, 4, true), [page.signOut, page.links[1], page.links[0], page.close]);
});

test('other keys, and Tab with Control or Command, are left to the browser', () => {
    const page = load();
    page.button.fire('click');
    assert.ok(!page.press('ArrowDown').prevented);
    assert.ok(!page.press('Tab', false, { ctrlKey: true }).prevented);
    assert.ok(!page.press('Tab', false, { metaKey: true }).prevented);
});

test('a radio group is one stop, the checked one', () => {
    const page = load({ radios: [{ name: 'stars' }, { name: 'stars', checked: true }, { name: 'stars' }] });
    page.button.fire('click');
    assert.deepStrictEqual(tabOrder(page, 2), [page.choices[1], page.links[0]]);
    assert.deepStrictEqual(tabOrder(page, 2, true), [page.choices[1], page.close]);
});

test('a radio group without a choice is one stop, the first one', () => {
    const page = load({ radios: [{ name: 'stars' }, { name: 'stars' }] });
    page.button.fire('click');
    assert.deepStrictEqual(tabOrder(page, 2), [page.choices[0], page.links[0]]);
});

test('Tab leaves a radio group from whichever radio has the focus', () => {
    const page = load({ radios: [{ name: 'stars' }, { name: 'stars' }, { name: 'stars', checked: true }] });
    page.button.fire('click');
    page.choices[1].focus();
    assert.deepStrictEqual(tabOrder(page, 1), [page.links[0]]);
    page.choices[1].focus();
    assert.deepStrictEqual(tabOrder(page, 1, true), [page.close]);
});

test('radio groups with other names or forms are separate stops', () => {
    const form = {};
    const page = load({ radios: [
        { name: 'stars', checked: true }, { name: 'size', checked: true }, { name: 'size', form, checked: true }] });
    page.button.fire('click');
    assert.deepStrictEqual(tabOrder(page, 4), [...page.choices, page.links[0]]);
});

test('controls taken out of the Tab order are skipped', () => {
    const page = load();
    page.links[0].tabIndex = -1;
    page.button.fire('click');
    assert.deepStrictEqual(tabOrder(page, 1), [page.links[1]]);
});

test('Tab comes back into the menu when focus was lost', () => {
    const page = load();
    page.button.fire('click');
    page.document.activeElement = null;
    page.press('Tab');
    assert.strictEqual(page.document.activeElement, page.close);
});

test('hidden controls are not part of the round', () => {
    const page = load();
    page.signOut.visible = false;
    page.button.fire('click');
    page.links[1].focus();
    page.press('Tab');
    assert.strictEqual(page.document.activeElement, page.close);
});

test('Tab works as usual while the menu is closed', () => {
    const page = load();
    page.document.activeElement = page.signOut;
    assert.ok(!page.press('Tab').prevented);
});

test('a press beside the panel closes it, a press on it does not', () => {
    const page = load();
    page.button.fire('click');
    page.menu.fire('pointerdown', inside);
    page.menu.fire('click', inside);
    assert.ok(page.menu.open);
    page.menu.fire('pointerdown', outside);
    page.menu.fire('click', outside);
    assert.ok(!page.menu.open);
});

test('a drag that starts on the panel and ends beside it keeps it open', () => {
    const page = load();
    page.button.fire('click');
    page.menu.fire('pointerdown', inside);
    page.menu.fire('click', outside);
    assert.ok(page.menu.open);
});

test('a keyboard click, which has no position, keeps it open', () => {
    const page = load();
    page.button.fire('click');
    page.menu.fire('click', { clientX: 0, clientY: 0 });
    assert.ok(page.menu.open);
});

test('a double click on the button leaves the menu open, wherever the second click lands', () => {
    for (const gap of [0, 100, 400, 900]) {
        const page = load();
        page.button.fire('click', { detail: 1, timeStamp: page.clock.now });
        const second = { detail: 2, timeStamp: page.clock.now + gap };
        page.close.fire('click', second);
        assert.ok(page.menu.open, `on the close button after ${gap} ms`);
        page.menu.fire('pointerdown', { ...outside, ...second });
        page.menu.fire('click', { ...outside, ...second });
        assert.ok(page.menu.open, `beside the panel after ${gap} ms`);
    }
});

test('a double tap, which a browser may report as two single ones, leaves the menu open', () => {
    const page = load();
    page.button.fire('click', { detail: 1, timeStamp: page.clock.now });
    page.close.fire('click', { detail: 1, timeStamp: page.clock.now + 300 });
    assert.ok(page.menu.open);
});

test('a single press on the close button closes the menu, and the keyboard never waits', () => {
    const page = load();
    page.button.fire('click', { detail: 1, timeStamp: page.clock.now });
    page.close.fire('click', { detail: 1, timeStamp: page.clock.now + 600 });
    assert.ok(!page.menu.open);
    page.button.fire('click', { detail: 0, timeStamp: page.clock.now });
    page.close.fire('click', { detail: 0, timeStamp: page.clock.now + 1 });
    assert.ok(!page.menu.open);
});

test('a double click on the close button does not open the menu again', () => {
    const page = load();
    page.button.fire('click', { detail: 1, timeStamp: page.clock.now });
    page.close.fire('click', { detail: 1, timeStamp: page.clock.now + 600 });
    page.button.fire('click', { detail: 2, timeStamp: page.clock.now + 1000 });
    assert.ok(!page.menu.open);
});

test('the second half of a double press that closes the menu does not press what was behind', () => {
    const spot = { clientX: 1360, clientY: 40 };
    const closed = () => {
        const page = load();
        page.button.fire('click', { detail: 1, timeStamp: page.clock.now });
        page.close.fire('click', { ...spot, detail: 1, timeStamp: page.clock.now + 600 });
        return { page, at: page.clock.now + 600 };
    };
    for (const [second, dropped, why] of [
        [{ ...spot, detail: 2 }, true, 'a double click'],
        [{ ...spot, clientY: 46, detail: 1 }, true, 'a double tap'],
        [{ clientX: 300, clientY: 400, detail: 1 }, false, 'a press somewhere else'],
        [{ clientX: 0, clientY: 0, detail: 0 }, false, 'the keyboard'],
    ]) {
        const { page, at } = closed();
        const sent = page.document.fire('click', { stopPropagation() {}, ...second, timeStamp: at + 200 });
        assert.strictEqual(sent.prevented, dropped, why);
    }
    const { page, at } = closed();
    assert.ok(!page.document.fire('click', { ...spot, detail: 1, timeStamp: at + 900 }).prevented, 'a later press');
});

test('the button leaves while reading down and returns on the way up', () => {
    const page = load();
    const tucked = () => 'data-tucked' in page.button.attributes;
    page.scrollTo(60);
    assert.ok(!tucked(), 'stays near the top');
    page.scrollTo(300);
    assert.ok(tucked(), 'leaves on the way down');
    page.scrollTo(296);
    assert.ok(tucked(), 'a tremble changes nothing');
    page.scrollTo(280);
    assert.ok(!tucked(), 'returns on the way up');
});

test('slow scrolling counts too', () => {
    const page = load();
    for (let y = 0; y <= 200; y += 2) page.scrollTo(y);
    assert.ok('data-tucked' in page.button.attributes);
});

test('a page reached with the back button is loaded again', () => {
    for (const [navigation, persisted, reloads] of [['navigate', false, 0], ['back_forward', false, 1], ['navigate', true, 1]]) {
        const page = load({ navigation });
        page.window.fire('pageshow', { persisted });
        assert.strictEqual(page.window.location.reloads, reloads, `${navigation} ${persisted}`);
    }
});

test('a page that answers a form is never loaded again, because that would send the form twice', () => {
    for (const [navigation, persisted] of [['back_forward', false], ['navigate', true]]) {
        const page = load({ navigation, reloadOnReturn: false });
        page.window.fire('pageshow', { persisted });
        assert.strictEqual(page.window.location.reloads, 0, `${navigation} ${persisted}`);
    }
});

test('Go back goes back, and is a plain link when there is nothing to go back to', () => {
    const page = load();
    assert.ok(page.back.fire('click').prevented);
    assert.strictEqual(page.window.history.went, 1);
    const fresh = load({ historyLength: 1 });
    assert.ok(!fresh.back.fire('click').prevented);
    assert.strictEqual(fresh.window.history.went, 0);
});

let failed = 0;
for (const [name, fn] of tests) {
    try { fn(); console.log('ok -', name); }
    catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
}
process.exit(failed ? 1 : 0);
