const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');
const tick = (ms = 3) => new Promise(resolve => setTimeout(resolve, ms));

function target(more = {}) {
    const listeners = {};
    return Object.assign({
        dataset: {}, style: {}, attributes: {}, isConnected: true, focused: 0, textContent: '',
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
        dispatchEvent(event) { this.fire(event.type); },
        closest: () => null,
        fire(type, event = {}) {
            const sent = Object.assign(event, { type, prevented: false, preventDefault() { this.prevented = true; } });
            (listeners[type] || []).forEach(fn => fn(sent));
            return sent;
        },
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; },
        contains(other) { return other === this || (other && other.inside === this); },
        querySelectorAll: () => [],
        focus() { this.focused++; this.page.document.activeElement = this; },
    }, more);
}

function makeParts(page, kind, { says = 'first', rows = [], gig = '' }) {
    const make = (id, more) => target({ id, page, ...more });
    const part = (id, content, focusInstead) => make(id, {
        content, dataset: { focusInstead },
        get innerHTML() { return JSON.stringify(this.content.words); },
        get childNodes() { return [this.content]; },
        replaceChildren(content) {
            this.content.elements.forEach(element => {
                element.isConnected = false;
                if (page.document.activeElement === element) page.document.activeElement = null;
            });
            this.content = content;
            content.elements.forEach(element => { element.inside = this; });
        },
        querySelectorAll(selector) { return selector === 'a.row' ? this.content.elements : []; },
    });
    const rowElements = rows.map(id => {
        const row = make('row-' + id, { dataset: { itemId: id } });
        row.closest = selector => (['a.row', '[data-item-id]'].includes(selector) ? row : null);
        return row;
    });
    const articleOf = make('', { isArticle: true, dataset: { itemId: gig } });
    const inArticle = { closest: selector => (selector === '[data-item-id]' ? articleOf : null) };
    const detail = gig ? [
        make(kind + '-title', { textContent: 'Title ' + gig, ...inArticle }),
        make('gig-apply', inArticle), make('gig-save', inArticle),
        articleOf,
    ] : [];
    const parts = {
        says: part('says', { words: says, elements: [] }, 'says'),
        [kind + 's-list']: part(kind + 's-list', { words: says + rows, elements: rowElements }, 'says'),
        [kind + '-details']: part(kind + '-details', { words: says + gig, elements: detail }, kind + '-title'),
    };
    Object.values(parts).forEach(owner => owner.content.elements.forEach(element => { element.inside = owner; }));
    return parts;
}

function find(parts, id) {
    return parts[id] || Object.values(parts).flatMap(part => part.content?.elements || []).find(element => element.id === id) || null;
}

function article(parts, kind) {
    return parts[kind + '-details'].content.elements.find(element => element.isArticle) || null;
}

function fakeHistory(page, address) {
    const [pathname, search = ''] = address.split('?');
    const entries = [{ state: null, pathname, search: search && '?' + search }];
    let at = 0;
    const split = to => ({ pathname: to.split('?')[0], search: to.includes('?') ? '?' + to.split('?')[1] : '' });
    const go = step => setTimeout(() => { at += step; page.window.fire('popstate'); }, 1);
    return {
        entries,
        get here() { return entries[at]; },
        get state() { return entries[at].state; },
        replaceState(state, title, to) { entries[at] = { state, ...split(to) }; },
        pushState(state, title, to) { entries.splice(at + 1, entries.length, { state, ...split(to) }); at++; },
        back() { go(-1); },
        forward() { go(1); },
    };
}

/**
 * first: what the page shows at the start, {says, rows, gig}, where gig is the chosen item of any kind.
 * controls: the elements of the filter form, or null for a page without one.
 */
function load({ kind = 'gig', first = {}, controls = [], address = `/${kind}s/`, signedIn = '', wide = true } = {}) {
    const page = { requests: [], messages: [], cleared: 0, ended: 0, reloads: 0, left: null };
    const parts = makeParts(page, kind, first);
    const make = (id, more) => (parts[id] = target({ id, page, ...more }));

    if (controls) {
        page.form = make(kind + '-filters', { elements: controls });
        page.send = make('send-filters');
    }
    page.side = make(kind + '-side', { append(child) { child.where = 'side'; } });
    page.panel = make(kind + '-panel');
    page.loading = make(kind + '-loading');
    page.close = target({ page });
    page.signIn = signedIn ? null : { search: '' };
    page.wayBack = () => new URLSearchParams(page.signIn.search).get('next');
    page.sheet = make(kind + '-sheet', {
        open: false, append(child) { child.where = 'sheet'; },
        showModal() { this.open = true; },
        close() { this.open = false; queueMicrotask(() => this.fire('close')); },
        querySelectorAll: selector => (selector === '[data-close]' ? [page.close] : []),
        getBoundingClientRect: () => ({ left: 0, right: 400, top: 100, bottom: 800 }),
    });
    const width = target({ page, matches: wide });
    page.resize = isWide => { width.matches = isWide; width.fire('change'); };

    page.document = target({
        page, body: { className: signedIn }, activeElement: null,
        getElementById: id => find(parts, id),
        querySelector: selector => ({
            '[data-list-of]': { dataset: { listOf: kind, address: `/${kind}s/` } },
            [`#${kind}-details [data-item-id]`]: article(parts, kind),
            '#sign-in-entry a': page.signIn,
        })[selector] || null,
        querySelectorAll: selector => (selector === '[data-live]' ? [parts.says, parts[kind + 's-list'], parts[kind + '-details']] : []),
    });
    page.window = target({ page, matchMedia: () => width });
    page.history = page.window.history = fakeHistory(page, address);
    page.window.location = {
        get pathname() { return page.history.here.pathname; },
        get search() { return page.history.here.search; },
        assign(to) { page.left = to; }, reload() { page.reloads++; },
    };

    const ctx = vm.createContext({
        window: page.window, document: page.document, AbortController, URLSearchParams, Event, setTimeout, clearTimeout,
        performance: { now: () => 0 },
        FormData: class {
            constructor(from) { this.entries = from.elements.filter(c => c.checked !== false).map(c => [c.name, c.value]); }
            [Symbol.iterator]() { return this.entries[Symbol.iterator](); }
        },
        DOMParser: class { parseFromString(answer) { return answer; } },
        fetch: (to, { signal }) => new Promise((resolve, reject) => {
            const answer = (what, ok = true) => resolve({ ok, status: ok ? 200 : 500, text: async () => what });
            page.requests.push({
                to, signal, fail: reject, answer,
                show(shown, className = '') {
                    const fresh = makeParts(page, kind, shown);
                    answer({ body: { className }, getElementById: id => find(fresh, id), querySelector: () => article(fresh, kind) });
                },
            });
        }),
        showMessage: (message, type) => page.messages.push([message, type]),
        endChanges: () => { page.ended++; },
        clearStatusMessages: () => { page.cleared++; page.messages.length = 0; },
    });
    for (const file of ['modal.js', 'live_parts.js', 'details_panel.js', 'list_page.js']) {
        vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    }
    page.document.fire('DOMContentLoaded');

    page.get = id => find(parts, id);
    page.change = () => page.form.fire('change');
    page.click = (id, event = {}) => page.get(kind + 's-list').fire('click', {
        target: page.get('row-' + id), button: 0, detail: 1, ...event });
    page.changeItem = (failure = '', removed) => page.document.fire('details-changed', { detail: { failure, removed } });
    page.address = () => page.history.here.pathname + page.history.here.search;
    page.shown = () => ({
        says: parts.says.content.words,
        gig: article(parts, kind)?.dataset.itemId || '',
        marked: parts[kind + 's-list'].content.elements.filter(row => row.attributes['aria-current']).map(row => row.dataset.itemId),
        address: page.address(),
        sheet: page.sheet.open,
    });
    page.isBusy = () => [kind + 's-list', kind + '-details'].some(id => 'aria-busy' in parts[id].attributes);
    return page;
}

async function run(tests) {
    let failed = 0;
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok -', name); }
        catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
    }
    process.exit(failed ? 1 : 0);
}

module.exports = { load, run, tick, target };
