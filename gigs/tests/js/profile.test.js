const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { run, tick, target } = require('./fake_list_page.js');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');
const { createMediaState } = require(path.join(jsDir, 'media_state.js'));

const typed = { username: 'ada', age: '34', about: 'Bio', profile_picture: '', media_links: '' };
const song = 'https://a.com/song';
const reply = (status, body) => () => Promise.resolve({ status, json: async () => body });
const saved = (...links) => reply(200, { success: true, media_links: links });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

function linkRow(page, address = '', id = '') {
    const link = target({ page, textContent: address });
    const button = target({ page, dataset: { linkId: String(id) } });
    const unsaved = target({ page, remove() { row.isUnsaved = false; } });
    const row = target({
        page, isUnsaved: !id, link, button,
        querySelector: selector => ({ '[data-address]': link, '[data-link-id]': button, '[data-unsaved]': unsaved, '.sr': target() })[selector],
        remove() { page.rows.splice(page.rows.indexOf(row), 1); },
    });
    const neighbour = step => ({ get: () => page.rows[page.rows.indexOf(row) + step] });
    Object.defineProperties(row, { nextElementSibling: neighbour(1), previousElementSibling: neighbour(-1) });
    button.closest = selector => (selector === 'li' ? row : button);
    return row;
}

function open(fetch, { isBand = false, links = [], confirm = () => true, savedPicture = null } = {}) {
    const page = { requests: [], rows: [], timers: new Map(), now: 0, freed: [], refreshed: 0, questions: [] };
    page.rows.push(...links.map(([address, id]) => linkRow(page, address, id)));
    const byId = {};
    const make = (id, more) => (byId[id] = target({ id, page, getAttribute(name) { return this.attributes[name] ?? null; }, ...more }));
    const document = target({
        cookie: 'csrftoken=abc', activeElement: null, getElementById: id => byId[id] || null,
        querySelector: selector => {
            if (selector === '#profile-details .face') return savedPicture && { src: savedPicture };
            const id = selector.match(/^\[data-link-id="(.+)"\]$/)?.[1];
            return page.rows.map(row => row.button).find(button => button.dataset.linkId === id) || null;
        },
    });
    page.document = document;
    const fields = Object.entries(typed).filter(([name]) => !isBand || !['age', 'media_links'].includes(name)).map(([name, value]) => {
        make(`id_${name}_error`, { hidden: true });
        const required = ['username', 'about'].includes(name) ? { required: `Missing ${name}.` } : {};
        return make(`id_${name}`, { name, value, dataset: required, getClientRects: () => [{}] });
    });
    const field = name => byId['id_' + name];
    const picture = field('profile_picture');
    Object.assign(picture.dataset, { maxSize: '1000', tooLarge: 'Too large.', unreadable: 'Not a picture.' });
    picture.files = [];
    Object.defineProperty(picture, 'value', { get: () => picture.files[0]?.name || '', set: () => { picture.files = []; } });
    if (!isBand) field('media_links').dataset.wrong = 'Not a web link.';
    make('picture-preview', { src: 'before', dataset: { placeholder: 'placeholder.png' } });
    make('own-links', { children: page.rows, append(row) { page.rows.push(row); } });
    make('new-link', { content: { firstElementChild: { cloneNode: () => linkRow(page) } } });
    for (const id of ['add-link', 'no-links', 'profile-progress', 'status-message']) make(id);
    make('delete-account', { dataset: { url: '/delete/', next: '/', question: 'Delete your account?' } });
    const button = target({ page });
    const form = make('profile-form', { dataset: { url: '/save/' }, elements: Object.assign([...fields], Object.fromEntries(fields.map(f => [f.name, f]))), querySelector: () => button });
    page.window = target({ location: { href: 'here', pathname: '/profile/', search: '' } });
    const ctx = vm.createContext({
        document, window: page.window, Promise, Error, createMediaState, performance: { now: () => page.now },
        AbortSignal: { timeout: time => { page.limit = time; return 'the limit'; } },
        FormData: class {
            constructor(from) { this.entries = new Map(from.elements.map(f => [f.name, f === picture ? picture.files[0] || '' : f.value])); }
            set(name, value) { this.entries.set(name, value); }
            [Symbol.iterator]() { return this.entries[Symbol.iterator](); }
        },
        URL: { createObjectURL: file => 'blob:' + file.name, revokeObjectURL: address => page.freed.push(address) },
        confirm: question => { page.questions.push(question); return confirm(); },
        setTimeout: (fn, time, ...more) => { page.timers.set(page.timers.size + 1, { due: page.now + time, act: () => fn(...more) }); return page.timers.size; },
        clearTimeout: id => { page.timers.delete(id); },
        fetch: (to, request) => { page.requests.push({ to, ...request, fields: request.body && Object.fromEntries(request.body) }); return fetch(page.requests.length); },
        createPageLoader: () => async () => 'fresh page', takeLiveParts: () => { page.refreshed++; if (page.cannotRefresh) throw new Error(); },
        isRepeatedClick: event => event.detail > 1,
    });
    for (const file of ['utils.js', 'fields.js', 'send_once.js', 'profile.js']) vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), ctx);
    document.fire('DOMContentLoaded');
    return Object.assign(page, {
        field, button, preview: byId['picture-preview'], save: () => form.fire('submit'), isSending: () => 'sending' in button.dataset,
        error: name => byId[`id_${name}_error`].textContent, message: () => byId['status-message'].textContent,
        progress: () => byId['profile-progress'].textContent, saysNoLinks: () => !byId['no-links'].hidden,
        choose(file) { picture.files = file ? [file] : []; picture.fire('change'); },
        add(address) { field('media_links').value = address; byId['add-link'].fire('click'); },
        remove(position) { byId['own-links'].fire('click', { target: page.rows[position].button }); },
        shown: () => page.rows.map(row => row.link.textContent),
        links: number => JSON.parse(page.requests[number].fields.media_links),
        removed: number => JSON.parse(page.requests[number].fields.delete_media),
        deleteAccount: (detail = 1) => byId['delete-account'].fire('click', { currentTarget: byId['delete-account'], detail }),
        isDeleting: () => 'sending' in byId['delete-account'].dataset,
    });
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('state: the links still wanted are sent, and an id is never used twice', () => {
    const state = createMediaState();
    const [a, b] = ['A', 'B', 'C'].map(url => state.addPending(url));
    state.remove(a); state.remove(b);
    const d = state.addPending('D');
    assert.deepStrictEqual(state.snapshot().links.map(link => link.url), ['C', 'D']);
    assert.ok(![a, b].includes(d));
});

test('state: edits made while a save was on its way are kept', () => {
    const state = createMediaState();
    state.addPending('A'); state.remove('7');
    const sent = state.snapshot();
    state.addPending('B'); state.remove('8');
    state.commit(sent, [{ id: 1, url: 'A' }]);
    assert.deepStrictEqual([state.snapshot().links.map(link => link.url), state.snapshot().deletes], [['B'], ['8']]);
});

test('every field is sent as one form that asks for JSON, then the page shows what is saved', async () => {
    const page = open(saved());
    assert.ok(page.save().prevented);
    assert.ok(page.isSending());
    assert.match(page.progress(), /Saving/);
    await tick();
    const [{ to, method, headers, signal, fields }] = page.requests;
    assert.deepStrictEqual([to, method, headers['X-CSRFToken'], headers.Accept, signal], ['/save/', 'POST', 'abc', 'application/json', 'the limit']);
    assert.deepStrictEqual(fields, { ...typed, media_links: '[]', delete_media: '[]' });
    assert.deepStrictEqual([page.message(), page.progress(), page.isSending(), page.refreshed], ['Profile saved.', '', false, 1]);
});

test('a band has no links and can save', async () => {
    const page = open(saved(), { isBand: true });
    page.save();
    await tick();
    assert.strictEqual(page.message(), 'Profile saved.');
});

test('quick presses send once, and a later one is explained', () => {
    const page = open(() => new Promise(() => {}));
    page.save(); page.save();
    assert.strictEqual(page.message(), '');
    page.now = 5000;
    page.save();
    assert.match(page.message(), /still being sent/);
    assert.strictEqual(page.requests.length, 1);
});

test('empty fields and a wrong typed link are named together, and the first gets the focus', () => {
    const page = open(saved());
    page.field('about').value = ' ';
    page.field('media_links').value = 'ftp://a.com';
    page.save();
    assert.deepStrictEqual([page.error('about'), page.error('media_links')], ['Missing about.', 'Not a web link.']);
    assert.strictEqual(page.document.activeElement, page.field('about'));
    assert.strictEqual(page.requests.length, 0);
});

test('a refusal is shown next to its fields and everything stays', async () => {
    const page = open(reply(400, { success: false, error: 'invalid', errors: { username: ['Taken.'], media_links: ['Wrong: x'] } }), { links: [['https://b.com', 3]] });
    page.add(song); page.remove(0);
    page.save();
    await tick();
    assert.deepStrictEqual([page.error('username'), page.error('media_links')], ['Taken.', 'Wrong: x']);
    assert.strictEqual(page.document.activeElement, page.field('username'));
    assert.deepStrictEqual([page.isSending(), page.refreshed, page.shown()], [false, 0, [song]]);
    page.save();
    assert.deepStrictEqual([page.links(1), page.removed(1)], [[song], ['3']]);
});

test('the demo says that nothing was saved', async () => {
    const page = open(reply(403, { success: false, error: 'demo_read_only', message: 'Not saved.' }));
    page.save();
    await tick();
    assert.strictEqual(page.message(), 'Not saved.');
});

test('without a clear answer nothing is claimed, and the same edits can be sent again', async () => {
    for (const fetch of [offline, reply(500, {}), reply(504, {})]) {
        const page = open(fetch);
        page.add(song);
        page.save();
        await tick();
        assert.match(page.message(), /could not confirm/);
        assert.deepStrictEqual([page.field('about').value, page.isSending(), page.progress()], ['Bio', false, '']);
        page.save();
        assert.deepStrictEqual(page.requests[1].fields, page.requests[0].fields);
    }
});

test('an ended session leads to sign in and back', async () => {
    const page = open(reply(401, {}));
    page.save();
    await tick();
    assert.strictEqual(page.window.location.href, '/login/?next=%2Fprofile%2F');
    assert.strictEqual(page.message(), '');
});

test('what was changed while saving is not called saved', async () => {
    for (const change of [page => { page.field('about').value = 'New'; }, page => page.add(song), page => page.choose({ name: 'b.png', size: 1 })]) {
        const page = open(saved());
        page.save();
        change(page);
        await tick();
        assert.match(page.message(), /Press Save profile again/);
    }
});

test('a saved profile is still called saved when the page cannot be updated', async () => {
    const page = open(saved());
    page.cannotRefresh = true;
    page.save();
    await tick();
    assert.match(page.message(), /was saved, but/);
});

test('a link is added once, marked as not saved, and saved once', async () => {
    const page = open(saved({ id: 42, url: song }));
    page.add(` ${song} `);
    assert.ok(page.rows[0].isUnsaved && !page.saysNoLinks());
    assert.deepStrictEqual([page.rows[0].link.href, page.field('media_links').value], [song, '']);
    page.add(song);
    assert.match(page.error('media_links'), /already/);
    page.field('media_links').value = '';
    page.save();
    await tick();
    assert.ok(!page.rows[0].isUnsaved);
    page.save();
    await tick();
    assert.deepStrictEqual([page.links(0), page.links(1)], [[song], []]);
    page.remove(0);
    page.save();
    assert.deepStrictEqual(page.removed(2), ['42']);
});

test('a typed link that was not added yet is saved too', () => {
    const page = open(saved());
    page.field('media_links').value = song;
    page.save();
    assert.deepStrictEqual([page.links(0), page.shown()], [[song], [song]]);
});

test('Enter in the link field adds the link and does not send the form', () => {
    const page = open(saved());
    page.field('media_links').value = song;
    assert.ok(page.field('media_links').fire('keydown', { key: 'Enter' }).prevented);
    assert.ok(!page.field('media_links').fire('keydown', { key: 'a' }).prevented);
    assert.deepStrictEqual([page.shown(), page.requests.length], [[song], 0]);
});

test('only a web address is taken as a link', () => {
    const page = open(saved());
    for (const wrong of ['', 'a.com', 'javascript:alert(1)', 'ftp://a.com', 'https://', 'https://a', 'https://a .com', 'data:text/html,https://a.com']) {
        page.add(wrong);
        assert.ok(page.error('media_links'), wrong);
        assert.strictEqual(page.field('media_links').value, wrong);
    }
    assert.deepStrictEqual(page.shown(), []);
    page.add('HTTP://a.com/x?y=1');
    assert.strictEqual(page.rows.length, 1);
});

test('after removing a link the focus goes to the next one, or to the field', () => {
    const page = open(saved(), { links: [['https://a.com', 1], ['https://b.com', 2]] });
    page.remove(0);
    assert.strictEqual(page.document.activeElement, page.rows[0].button);
    page.remove(0);
    assert.strictEqual(page.document.activeElement, page.field('media_links'));
    assert.ok(page.saysNoLinks());
});

test('a link removed while it was being saved is removed with the next save', async () => {
    const page = open(saved({ id: 42, url: song }));
    page.add(song);
    page.save();
    page.remove(0);
    await tick();
    assert.match(page.message(), /Press Save profile again/);
    page.save();
    assert.deepStrictEqual(page.removed(1), ['42']);
});

test('a chosen picture is shown before saving, its address is freed, and it is sent once', async () => {
    const page = open(saved());
    const file = { name: 'me.png', size: 1000 };
    page.choose(file);
    assert.strictEqual(page.preview.src, 'blob:me.png');
    assert.deepStrictEqual(page.freed, []);
    page.preview.onload();
    assert.deepStrictEqual(page.freed, ['blob:me.png']);
    page.save();
    await tick();
    assert.strictEqual(page.requests[0].fields.profile_picture, file);
    assert.strictEqual(page.message(), 'Profile saved.');
    page.save();
    assert.strictEqual(page.requests[1].fields.profile_picture, '');
});

test('a file that is too large or no picture is explained and taken out, and the saved picture is back', () => {
    for (const savedPicture of ['/media/saved.png', null]) {
        const page = open(saved(), { savedPicture });
        page.choose({ name: 'big.png', size: 1001 });
        assert.deepStrictEqual([page.error('profile_picture'), page.field('profile_picture').files.length], ['Too large.', 0]);
        page.choose({ name: 'words.png', size: 10 });
        assert.strictEqual(page.error('profile_picture'), '');
        page.preview.onerror();
        assert.deepStrictEqual([page.error('profile_picture'), page.field('profile_picture').files.length], ['Not a picture.', 0]);
        assert.strictEqual(page.preview.src, savedPicture || 'placeholder.png');
        assert.deepStrictEqual(page.freed, ['blob:words.png']);
    }
});

test('a save after a refused file says that the picture is not saved, once', async () => {
    const page = open(saved());
    page.choose({ name: 'big.png', size: 1001 });
    page.save();
    await tick();
    assert.strictEqual(page.message(), 'Profile saved, but not the picture. Too large.');
    page.save();
    await tick();
    assert.strictEqual(page.message(), 'Profile saved.');
});

test('taking back the choice shows the saved picture', () => {
    const page = open(saved(), { savedPicture: '/media/saved.png' });
    page.choose({ name: 'me.png', size: 10 });
    page.choose(null);
    assert.strictEqual(page.preview.src, '/media/saved.png');
});

test('deleting asks first, and a no sends nothing', () => {
    const page = open(saved(), { confirm: () => false });
    page.deleteAccount();
    page.deleteAccount(2);
    assert.deepStrictEqual([page.questions, page.requests.length], [['Delete your account?'], 0]);
});

test('after a yes the account is deleted once and the person leaves the page', async () => {
    const page = open(reply(200, { success: true }));
    page.deleteAccount(); page.deleteAccount();
    await tick();
    assert.deepStrictEqual(page.requests.map(({ to, method }) => [to, method]), [['/delete/', 'POST']]);
    assert.strictEqual(page.window.location.href, '/');
});

test('an account that was not deleted, or perhaps, is never called deleted', async () => {
    for (const [fetch, words] of [[reply(403, { success: false, error: 'demo_read_only', message: 'Not saved.' }), /^Not saved\.$/],
        [offline, /could not confirm/], [reply(500, {}), /could not confirm/]]) {
        const page = open(fetch);
        page.deleteAccount();
        await tick();
        assert.match(page.message(), words);
        assert.deepStrictEqual([page.window.location.href, page.isDeleting()], ['here', false]);
    }
});

run(tests);
