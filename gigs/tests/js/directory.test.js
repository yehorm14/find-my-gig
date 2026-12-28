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

test('a sheet that was closed stays closed through a wide window, until a row is chosen again', async () => {
    for (const kind of ['gig', 'band', 'musician']) {
        for (const close of [page => page.history.back(), page => page.sheet.close()]) {
            const page = load({ kind, first: showing('1'), wide: false });
            page.click('2');
            page.requests[0].show(showing('2'));
            await tick();
            close(page);
            await tick(10);
            page.resize(true);
            assert.deepStrictEqual(page.shown(), { says: 'people', gig: '2', marked: ['2'], address: `/${kind}s/`, sheet: false });
            page.resize(false);
            assert.deepStrictEqual([page.sheet.open, page.address()], [false, `/${kind}s/`]);
            page.resize(true);
            page.click('2');
            page.resize(false);
            assert.deepStrictEqual([page.sheet.open, page.address(), page.requests.length], [true, `/${kind}s/?${kind}=2`, 1]);
        }
    }
});

test('a sheet closed while a change is loading stays closed, also when the list cannot be loaded', async () => {
    const people = load({ kind: 'musician', first: showing('2'), wide: false, address: '/musicians/?musician=2' });
    people.changeItem();
    people.sheet.close();
    await tick(10);
    people.requests[1].fail(new TypeError('offline'));
    await tick();
    people.resize(true);
    people.resize(false);
    assert.deepStrictEqual([people.sheet.open, people.address()], [false, '/musicians/']);
});

test('the forward button opens a closed sheet again without another request', async () => {
    const bands = load({ kind: 'band', first: showing('1'), controls: null, wide: false });
    bands.click('2');
    bands.requests[0].show(showing('2'));
    await tick();
    bands.history.back();
    await tick(10);
    bands.history.forward();
    await tick(10);
    assert.deepStrictEqual([bands.shown().gig, bands.sheet.open, bands.address(), bands.requests.length], ['2', true, '/bands/?band=2', 1]);
});

test('the Sign in link of the menu leads back to the list with the profile that is open', async () => {
    for (const [kind, query] of [['band', 'page=2'], ['musician', 'instrument=Bass']]) {
        for (const wide of [true, false]) {
            const list = `/${kind}s/?${query}`;
            const page = load({ kind, first: showing('1'), wide, address: list });
            page.click('2');
            page.requests[0].show(showing('2'));
            await tick();
            assert.strictEqual(page.wayBack(), `${list}&${kind}=2`);
            if (!wide) {
                page.sheet.close();
                await tick(10);
                assert.strictEqual(page.wayBack(), list, 'no profile is open any more');
            }
            page.click('3');
            page.requests[1].show({ says: 'fewer', rows: ['1', '2'], gig: '1' });
            await tick(10);
            assert.strictEqual(page.wayBack(), list, 'the profile is gone');
        }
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
