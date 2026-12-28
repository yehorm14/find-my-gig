const assert = require('assert');
const { load, run, tick } = require('./fake_list_page.js');

const showing = id => ({ says: 'people', rows: ['1', '2', '3'], gig: id });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a band opens beside the list and is named in the address, on a page without filters', async () => {
    const bands = load({ kind: 'band', first: showing('1'), controls: null, address: '/bands/?page=2' });
    bands.click('2');
    assert.strictEqual(bands.requests[0].to, '/bands/?page=2&band=2');
    bands.requests[0].show(showing('2'));
    await tick();
    assert.deepStrictEqual(bands.shown(), { says: 'people', gig: '2', marked: ['2'], address: '/bands/?page=2&band=2', sheet: false });
});

test('quick presses on several bands end on the last one', async () => {
    const bands = load({ kind: 'band', first: showing('1'), controls: null });
    for (const id of ['2', '1', '3']) bands.click(id);
    for (const index of [2, 0, 1]) { bands.requests[index].show(showing(['2', '1', '3'][index])); await tick(); }
    assert.deepStrictEqual([bands.shown().gig, bands.shown().marked, bands.address()], ['3', ['3'], '/bands/?band=3']);
});

test('the sheet is closed by the back button and by itself, with the focus back on the row', async () => {
    for (const close of [page => page.history.back(), page => page.sheet.close()]) {
        const people = load({ kind: 'musician', first: showing('1'), wide: false, address: '/musicians/?instrument=Bass' });
        people.click('2');
        people.requests[0].show(showing('2'));
        await tick();
        assert.ok(people.sheet.open);
        close(people);
        await tick(10);
        assert.deepStrictEqual([people.sheet.open, people.address()], [false, '/musicians/?instrument=Bass']);
        assert.strictEqual(people.document.activeElement.id, 'row-2');
    }
});

test('slow, failed and removed profiles are named for what they are', async () => {
    for (const kind of ['band', 'musician']) {
        const page = load({ kind, first: showing('1'), controls: null });
        page.click('2');
        await tick(450);
        assert.strictEqual(page.loading.textContent, `Loading the ${kind}`);
        page.requests[0].fail(new TypeError('offline'));
        await tick();
        assert.deepStrictEqual(page.messages, [[`Could not load this ${kind}. Please try again.`, 'error']]);
        assert.strictEqual(page.shown().gig, '1');
        page.click('2');
        page.requests[1].show({ says: 'fewer', rows: ['1', '3'], gig: '1' });
        await tick();
        assert.deepStrictEqual(page.messages, [[`This ${kind} is no longer there.`, 'error']]);
    }
});

test('the focus never moves from a button to the same button of another person', async () => {
    const people = load({ kind: 'musician', first: showing('2'), address: '/musicians/?musician=2' });
    people.get('gig-apply').focus();
    people.changeItem();
    people.requests[0].show({ says: 'fewer', rows: ['1', '3'], gig: '1' });
    await tick();
    assert.strictEqual(people.document.activeElement.id, 'musician-title');
});

test('the instrument filter loads the list again and says so when that fails', async () => {
    const people = load({ kind: 'musician', first: showing('1'), controls: [{ name: 'instrument', value: 'Keys/Synth' }] });
    people.change();
    assert.strictEqual(people.requests[0].to, '/musicians/?instrument=Keys%2FSynth');
    people.requests[0].fail(new TypeError('offline'));
    await tick();
    assert.deepStrictEqual(people.messages, [['Could not load the musicians. Please try again.', 'error']]);
});

run(tests);
