const assert = require('assert');
const { load, run, tick } = require('./fake_list_page.js');

const FIRST = { says: 'all', rows: ['1', '2', '3'], gig: '1' };
const GIG_FAILED = [['Could not load this gig. Please try again.', 'error']];
const radio = value => ({ name: 'instrument', value, checked: true });
const showing = gig => ({ ...FIRST, gig });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

async function openGig(gigs, id) {
    gigs.click(id);
    gigs.requests.at(-1).show(showing(id));
    await tick();
}

test('beside the list: a row shows its gig, marks it and names it in the address without a new entry', async () => {
    const gigs = load({ first: FIRST, address: '/gigs/?instrument=Bass&page=2' });
    assert.strictEqual(gigs.panel.where, 'side');
    assert.deepStrictEqual(gigs.shown().marked, ['1'], 'the first gig when nothing is chosen');
    assert.ok(gigs.click('2').prevented);
    assert.strictEqual(gigs.requests[0].to, '/gigs/?instrument=Bass&page=2&gig=2');
    assert.deepStrictEqual(gigs.shown().marked, ['2'], 'marked at once');
    gigs.requests[0].show(showing('2'));
    await tick();
    assert.deepStrictEqual(gigs.shown(), { says: 'all', gig: '2', marked: ['2'], address: gigs.requests[0].to, sheet: false });
    assert.strictEqual(gigs.history.entries.length, 1);
    assert.strictEqual(gigs.loading.textContent, 'Showing Title 2');
});

test('new tab, new window, download and middle click are left to the browser', () => {
    const gigs = load({ first: FIRST });
    for (const how of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
        assert.ok(!gigs.click('2', how).prevented, JSON.stringify(how));
    }
    assert.strictEqual(gigs.requests.length, 0);
});

test('quick clicks end on the last gig in whatever order the answers arrive', async () => {
    for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0], [2, 0, 1]]) {
        const gigs = load({ first: FIRST });
        for (const id of ['2', '1', '3']) gigs.click(id);
        for (const index of order) { gigs.requests[index].show(showing(['2', '1', '3'][index])); await tick(); }
        assert.strictEqual(gigs.shown().gig, '3', String(order));
        assert.deepStrictEqual(gigs.shown().marked, ['3']);
        assert.strictEqual(gigs.address(), '/gigs/?gig=3');
    }
});

test('a gig that cannot be loaded says so and leaves everything as it was', async () => {
    for (const wide of [true, false]) {
        const gigs = load({ first: FIRST, wide });
        gigs.click('2');
        gigs.requests[0].fail(new TypeError('offline'));
        await tick(10);
        assert.deepStrictEqual(gigs.shown(), { says: 'all', gig: '1', marked: wide ? ['1'] : [], address: '/gigs/', sheet: false });
        assert.deepStrictEqual(gigs.messages, GIG_FAILED);
        assert.ok(!gigs.isBusy() && !gigs.get('gig-details').inert);
        await openGig(gigs, '2');
        assert.strictEqual(gigs.shown().gig, '2');
    }
});

test('a slow gig says that it is loading, and cannot be acted on until it is there', async () => {
    const gigs = load({ first: FIRST });
    gigs.click('2');
    assert.ok(gigs.get('gig-details').inert);
    assert.strictEqual(gigs.loading.textContent, '');
    await tick(450);
    assert.strictEqual(gigs.loading.textContent, 'Loading the gig');
    gigs.requests[0].show(showing('2'));
    await tick();
    assert.ok(!gigs.get('gig-details').inert);
});

test('a gig that was removed says so and shows the list as it is now', async () => {
    for (const wide of [true, false]) {
        const gigs = load({ first: FIRST, wide });
        gigs.click('2');
        gigs.requests[0].show({ says: 'fewer', rows: ['1', '3'], gig: '1' });
        await tick(10);
        assert.deepStrictEqual(gigs.shown(), { says: 'fewer', gig: '1', marked: wide ? ['1'] : [], address: '/gigs/', sheet: false });
        assert.deepStrictEqual(gigs.messages, [['This gig is no longer there.', 'error']]);
    }
});

test('when the gig of a pressed button is gone, the focus is not on a button of another gig', async () => {
    for (const pressed of ['gig-apply', 'gig-save']) for (const gig of ['1', '']) {
        const wide = load({ first: showing('2'), address: '/gigs/?gig=2' });
        wide.get(pressed).focus();
        wide.changeItem();
        wide.requests[0].show({ says: 'fewer', rows: gig ? ['1', '3'] : [], gig });
        await tick();
        assert.deepStrictEqual(wide.messages, [['This gig is no longer there.', 'error']]);
        assert.strictEqual(wide.document.activeElement.id, gig ? 'gig-title' : 'says');

        const narrow = load({ first: FIRST, wide: false });
        await openGig(narrow, '2');
        narrow.get(pressed).focus();
        narrow.changeItem();
        narrow.requests[1].show({ says: 'fewer', rows: gig ? ['1', '3'] : [], gig });
        await tick(10);
        assert.ok(!narrow.sheet.open);
        assert.strictEqual(narrow.document.activeElement.id, 'says');
    }
});

test('a gig closed before the answer to its change arrives is still the one a wide window shows', async () => {
    for (const isAnsweredFirst of [false, true]) {
        const gigs = load({ first: FIRST, wide: false });
        await openGig(gigs, '2');
        if (isAnsweredFirst) gigs.changeItem();
        gigs.sheet.close();
        await tick(10);
        if (!isAnsweredFirst) gigs.changeItem();
        assert.strictEqual(gigs.requests.at(-1).to, '/gigs/?gig=2');
        gigs.requests.at(-1).show({ ...showing('2'), says: 'changed' });
        await tick();
        gigs.resize(true);
        assert.deepStrictEqual(gigs.shown(), { says: 'changed', gig: '2', marked: ['2'], address: '/gigs/', sheet: false });
        gigs.resize(false);
        assert.ok(!gigs.sheet.open);
    }
});

test('a deleted gig is gone from the list, and that is said once it is, with the focus off every button', async () => {
    for (const wide of [true, false]) for (const gig of ['1', '']) {
        const gigs = load({ first: FIRST, wide });
        await openGig(gigs, '2');
        gigs.get('gig-apply').focus();
        gigs.changeItem('Reload it.', { item: '2', done: 'Gig deleted.' });
        assert.strictEqual(gigs.requests[1].to, '/gigs/');
        assert.deepStrictEqual(gigs.messages, []);
        gigs.requests[1].show({ says: 'fewer', rows: gig ? ['1', '3'] : [], gig });
        await tick(10);
        assert.deepStrictEqual(gigs.shown(), { says: 'fewer', gig, marked: wide && gig ? [gig] : [], address: '/gigs/', sheet: false });
        assert.deepStrictEqual(gigs.messages, [['Gig deleted.', 'success']]);
        assert.strictEqual(gigs.document.activeElement.id, wide && gig ? 'gig-title' : 'says');
    }
});

test('a gig deleted after another one was opened leaves the other one open', async () => {
    const gigs = load({ first: FIRST, wide: false });
    await openGig(gigs, '3');
    gigs.changeItem('', { item: '2', done: 'Gig deleted.' });
    gigs.requests[1].show({ says: 'fewer', rows: ['1', '3'], gig: '3' });
    await tick(10);
    assert.deepStrictEqual(gigs.shown(), { says: 'fewer', gig: '3', marked: ['3'], address: '/gigs/?gig=3', sheet: true });
    assert.deepStrictEqual(gigs.messages, [['Gig deleted.', 'success']]);
});

test('when the page cannot be loaded after a delete, the message says to reload', async () => {
    const gigs = load({ first: FIRST });
    gigs.changeItem('Reload it.', { item: '1', done: 'Gig deleted.' });
    gigs.requests[0].fail(new TypeError('offline'));
    await tick();
    assert.deepStrictEqual(gigs.messages, [['Reload it.', 'error']]);
});

test('after a change the focus stays on the button of the same gig', async () => {
    const gigs = load({ first: showing('2'), address: '/gigs/?gig=2' });
    gigs.get('gig-save').focus();
    gigs.changeItem();
    gigs.requests[0].show({ ...showing('2'), says: 'changed' });
    await tick();
    assert.strictEqual(gigs.document.activeElement, gigs.get('gig-save'));
});

test('a change ends when the page has been updated, or when that failed', async () => {
    for (const finish of [request => request.show(showing('1')), request => request.fail(new TypeError('offline'))]) {
        const gigs = load({ first: FIRST });
        gigs.changeItem();
        assert.strictEqual(gigs.ended, 0);
        finish(gigs.requests[0]);
        await tick();
        assert.strictEqual(gigs.ended, 1);
    }
});

test('on a narrow page the gig opens in the sheet, with an entry that the back button takes away', async () => {
    const gigs = load({ first: FIRST, wide: false, address: '/gigs/?urgent=1' });
    assert.strictEqual(gigs.panel.where, 'sheet');
    assert.deepStrictEqual(gigs.shown().marked, []);
    await openGig(gigs, '2');
    assert.deepStrictEqual(gigs.shown(), { says: 'all', gig: '2', marked: ['2'], address: '/gigs/?urgent=1&gig=2', sheet: true });
    gigs.history.back();
    await tick(10);
    assert.deepStrictEqual(gigs.shown(), { says: 'all', gig: '2', marked: [], address: '/gigs/?urgent=1', sheet: false });
    assert.strictEqual(gigs.document.activeElement.id, 'row-2');
    assert.strictEqual(gigs.requests.length, 1, 'nothing is loaded for it');
    gigs.history.forward();
    await tick(10);
    assert.ok(gigs.sheet.open);
});

test('closing the sheet itself goes back too, so no entry is left behind', async () => {
    const gigs = load({ first: FIRST, wide: false });
    for (const id of ['2', '3', '2']) {
        await openGig(gigs, id);
        gigs.sheet.close();
        await tick(10);
        assert.strictEqual(gigs.address(), '/gigs/');
        assert.strictEqual(gigs.history.entries.length, 2);
        assert.strictEqual(gigs.document.activeElement.id, 'row-' + id);
    }
});

test('the Sign in link of the menu leads back to the list with the gig that is open', async () => {
    for (const wide of [true, false]) {
        const gigs = load({ first: FIRST, wide, address: '/gigs/?instrument=Keys%2FSynth' });
        gigs.click('1');
        assert.strictEqual(gigs.requests.length, 0, 'the first gig is there already');
        assert.strictEqual(gigs.wayBack(), '/gigs/?instrument=Keys%2FSynth&gig=1');
        await openGig(gigs, '2');
        assert.strictEqual(gigs.wayBack(), '/gigs/?instrument=Keys%2FSynth&gig=2');
        if (wide) continue;
        gigs.sheet.close();
        await tick(10);
        assert.strictEqual(gigs.wayBack(), '/gigs/?instrument=Keys%2FSynth', 'no gig is open any more');
    }
});

test('the Sign in link does not lead back to a gig that is gone', async () => {
    const gigs = load({ first: FIRST });
    gigs.click('2');
    gigs.requests[0].show({ says: 'fewer', rows: ['1', '3'], gig: '1' });
    await tick();
    assert.strictEqual(gigs.wayBack(), '/gigs/');
});

test('a row pressed right after closing the sheet opens, before and after the browser starts going back', async () => {
    for (const isGoingBack of [false, true]) {
        const gigs = load({ first: FIRST, wide: false });
        await openGig(gigs, '2');
        gigs.sheet.close();
        if (isGoingBack) await Promise.resolve();
        gigs.click('3');
        assert.strictEqual(gigs.requests.length, isGoingBack ? 1 : 2);
        await tick(10);
        gigs.requests[1].show(showing('3'));
        await tick();
        assert.strictEqual(gigs.address(), '/gigs/?gig=3');
        assert.ok(gigs.sheet.open);
        assert.strictEqual(gigs.history.entries.length, 2);
    }
});

test('going back while the gig is loading keeps the filters that were chosen', async () => {
    const choice = radio('');
    const gigs = load({ first: FIRST, wide: false, controls: [choice] });
    choice.value = 'Bass';
    gigs.change();
    gigs.click('2');
    assert.strictEqual(gigs.requests[1].to, '/gigs/?instrument=Bass&gig=2');
    gigs.history.back();
    await tick(10);
    assert.strictEqual(gigs.requests[2].to, '/gigs/?instrument=Bass');
    gigs.requests[2].show({ says: 'bass', rows: ['2'], gig: '2' });
    await tick();
    assert.deepStrictEqual(gigs.shown(), { says: 'bass', gig: '2', marked: [], address: '/gigs/?instrument=Bass', sheet: false });
});

test('an address with a gig opens it at every width, and back leads to the list', async () => {
    const wide = load({ first: showing('2'), address: '/gigs/?urgent=1&gig=2' });
    assert.deepStrictEqual([wide.sheet.open, wide.shown().marked], [false, ['2']]);
    const narrow = load({ first: showing('2'), address: '/gigs/?urgent=1&gig=2', wide: false });
    assert.ok(narrow.sheet.open);
    narrow.history.back();
    await tick(10);
    assert.deepStrictEqual([narrow.sheet.open, narrow.address(), narrow.reloads], [false, '/gigs/?urgent=1', 0]);
    const gone = load({ first: FIRST, address: '/gigs/?gig=99', wide: false });
    assert.ok(!gone.sheet.open);
});

test('a filter keeps the chosen gig while the list has it, and else shows the first one', async () => {
    const choice = radio('');
    const gigs = load({ first: FIRST, controls: [choice] });
    await openGig(gigs, '2');
    choice.value = 'Bass';
    gigs.change();
    assert.strictEqual(gigs.requests[1].to, '/gigs/?instrument=Bass&gig=2');
    gigs.requests[1].show({ says: 'bass', rows: ['2', '3'], gig: '2' });
    await tick();
    assert.deepStrictEqual([gigs.shown().gig, gigs.address()], ['2', '/gigs/?instrument=Bass&gig=2']);
    choice.value = 'Drums';
    gigs.change();
    gigs.requests[2].show({ says: 'drums', rows: ['5'], gig: '2' });
    await tick();
    assert.strictEqual(gigs.requests[3].to, '/gigs/?instrument=Drums');
    gigs.requests[3].show({ says: 'drums', rows: ['5'], gig: '5' });
    await tick();
    assert.deepStrictEqual(gigs.shown(), { says: 'drums', gig: '5', marked: ['5'], address: '/gigs/?instrument=Drums', sheet: false });
});

test('a button in the panel makes its gig the chosen one, also when the list loses it', async () => {
    const gigs = load({ first: FIRST, address: '/gigs/?yours=1' });
    gigs.get('gig-details').fire('click', { target: { closest: () => ({}) } });
    assert.strictEqual(gigs.address(), '/gigs/?yours=1&gig=1');
    gigs.changeItem();
    gigs.requests[0].show({ says: 'fewer', rows: ['2', '3'], gig: '1' });
    await tick();
    assert.deepStrictEqual(gigs.shown(), { says: 'fewer', gig: '1', marked: [], address: '/gigs/?yours=1&gig=1', sheet: false });
});

test('crossing 960 px moves an open gig between the sheet and the panel', async () => {
    const gigs = load({ first: FIRST });
    gigs.resize(false);
    assert.deepStrictEqual([gigs.sheet.open, gigs.shown().marked, gigs.panel.where], [false, [], 'sheet'], 'nothing chosen, no sheet');
    gigs.resize(true);
    await openGig(gigs, '2');
    gigs.resize(false);
    assert.ok(gigs.sheet.open);
    gigs.resize(true);
    await tick(10);
    assert.deepStrictEqual(gigs.shown(), { says: 'all', gig: '2', marked: ['2'], address: '/gigs/?gig=2', sheet: false });
    assert.strictEqual(gigs.panel.where, 'side');
    gigs.resize(false);
    gigs.history.back();
    await tick(10);
    assert.deepStrictEqual([gigs.sheet.open, gigs.address(), gigs.reloads], [false, '/gigs/', 0]);
});

test('with the keyboard the focus follows to the details beside the list, and Escape brings it back', async () => {
    for (const press of [gigs => gigs.click('2', { detail: 0 }), gigs => {
        gigs.get('gigs-list').fire('keydown', { key: 'Enter' });
        gigs.click('2');
    }]) {
        const gigs = load({ first: FIRST });
        press(gigs);
        gigs.requests[0].show(showing('2'));
        await tick();
        assert.strictEqual(gigs.document.activeElement.id, 'gig-title');
        gigs.get('gig-details').fire('keydown', { key: 'Escape' });
        assert.strictEqual(gigs.document.activeElement.id, 'row-2');
    }
    const mouse = load({ first: FIRST });
    await openGig(mouse, '2');
    assert.strictEqual(mouse.document.activeElement, null);
});

run(tests);
