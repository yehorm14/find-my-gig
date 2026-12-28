const assert = require('assert');
const { load, run, tick } = require('./fake_list_page.js');

const LIST_FAILED = [['Could not load the gigs. Please try again.', 'error']];
const instrument = value => ({ name: 'instrument', value, checked: true });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a choice asks for its address without empty filters, and shows the answer', async () => {
    const urgent = { name: 'urgent', value: '1', checked: false };
    const gigs = load({ controls: [instrument('Keys/Synth'), { name: 'city', value: '' }, urgent, { name: 'sort', value: 'name' }], address: '/?page=2' });
    assert.ok(gigs.send.hidden);
    gigs.change();
    assert.strictEqual(gigs.requests[0].to, '/gigs/?instrument=Keys%2FSynth&sort=name');
    assert.ok(gigs.isBusy());
    gigs.requests[0].show({ says: 'keys', rows: ['4', '5'], gig: '4' });
    await tick();
    assert.deepStrictEqual(gigs.shown(), { says: 'keys', gig: '4', marked: ['4'], address: gigs.requests[0].to, sheet: false });
    assert.ok(!gigs.isBusy());
    assert.strictEqual(gigs.history.entries.length, 1);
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
        for (const index of order) { gigs.requests[index].show({ says: gigs.requests[index].to }); await tick(); }
        assert.strictEqual(gigs.shown().says, '/gigs/?instrument=Guitar', String(order));
        assert.strictEqual(gigs.address(), '/gigs/?instrument=Guitar');
        assert.deepStrictEqual(gigs.messages, []);
    }
});

test('a failed request says so and puts the filters back to what is shown', async () => {
    const failures = {
        offline: request => request.fail(new TypeError('offline')),
        'server error': request => request.answer('', false),
        'another page': request => request.answer({ body: { className: '' }, getElementById: () => null, querySelector: () => null }),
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
        assert.strictEqual(gigs.shown().says, 'first');
        assert.deepStrictEqual(gigs.messages, LIST_FAILED);
        assert.ok(!gigs.isBusy());
        urgent.checked = true;
        gigs.change();
        assert.deepStrictEqual(gigs.messages, [], 'the next choice takes the message away');
        gigs.requests[1].show({ says: 'urgent' });
        await tick();
        assert.strictEqual(gigs.shown().says, 'urgent', 'and works');
    }
});

test('after a change the list is loaded again on the same page, and never undoes a choice on its way', async () => {
    const radio = instrument('');
    const gigs = load({ controls: [radio], address: '/gigs/?page=2' });
    gigs.changeItem();
    assert.strictEqual(gigs.requests[0].to, '/gigs/?page=2');
    radio.value = 'Bass';
    gigs.change();
    gigs.changeItem();
    assert.strictEqual(gigs.requests[2].to, '/gigs/?instrument=Bass');
});

test('a list that cannot be loaded after a change says what the change said to say', async () => {
    for (const [failure, messages] of [['Reload it.', [['Reload it.', 'error']]], ['', []]]) {
        const gigs = load();
        gigs.changeItem(failure);
        gigs.requests[0].fail(new TypeError('offline'));
        await tick();
        assert.deepStrictEqual(gigs.messages, messages);
    }
});

test('the focus stays on the same row, or goes to the heading when the row is gone', async () => {
    for (const [rows, focus] of [[['7', '8'], 'row-7'], [['8'], 'says']]) {
        const gigs = load({ first: { rows: ['7'], gig: '7' } });
        gigs.get('row-7').focus();
        gigs.change();
        gigs.requests[0].show({ says: 'new', rows, gig: rows[0] });
        await tick();
        assert.strictEqual(gigs.document.activeElement, gigs.get(focus));
    }
});

test('someone signed out in the meantime gets the whole page', async () => {
    const gigs = load({ signedIn: 'user-logged-in' });
    gigs.change();
    gigs.requests[0].show({ says: 'x' });
    await tick();
    assert.strictEqual(gigs.left, '/gigs/');
    assert.strictEqual(gigs.shown().says, 'first');
});

test('going back to an address with other filters loads it', async () => {
    const gigs = load({ controls: [instrument('Bass')] });
    gigs.window.fire('popstate');
    assert.strictEqual(gigs.reloads, 0);
    gigs.change();
    gigs.requests[0].show({ says: 'bass' });
    await tick();
    gigs.history.here.search = '';
    gigs.window.fire('popstate');
    assert.strictEqual(gigs.reloads, 1);
});

run(tests);
