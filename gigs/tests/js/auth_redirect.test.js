// Regression tests for the 401 handling in readJson (utils.js) and readJsonResponse (dashboard.js).
// Run with: node gigs/tests/js/auth_redirect.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');

function load(pathname, search) {
    const location = { pathname, search, href: pathname + search };
    const ctx = vm.createContext({
        document: { addEventListener() {}, cookie: '' },
        window: { location, addEventListener() {} },
        console, Promise, JSON, setTimeout, clearTimeout,
    });
    vm.runInContext(fs.readFileSync(path.join(jsDir, 'utils.js'), 'utf8').split('// FORCE FRESH')[0], ctx);
    vm.runInContext(fs.readFileSync(path.join(jsDir, 'dashboard.js'), 'utf8'), ctx);
    return { ctx, location };
}

function res(status, body) {
    return {
        ok: status < 400, status, redirected: false,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve(body),
    };
}

/** Resolves to 'pending' if the promise has not settled after a few ticks. */
function settles(promise) {
    return Promise.race([
        promise.then(() => 'resolved', () => 'rejected'),
        new Promise((r) => setTimeout(() => r('pending'), 20)),
    ]);
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

for (const helper of ['readJson', 'readJsonResponse']) {
    test(`${helper}: a 401 goes to login with the page and query string kept, encoded`, async () => {
        const { ctx, location } = load('/gigs/', '?q=jazz&page=2');
        const result = ctx[helper](res(401, { success: false, error: 'login_required' }));
        assert.strictEqual(location.href, '/login/?next=' + encodeURIComponent('/gigs/?q=jazz&page=2'));
        // Callers never see a result, so they cannot flash an error or alert while the page leaves.
        assert.strictEqual(await settles(result), 'pending');
    });

    test(`${helper}: other statuses pass the JSON body through without redirecting`, async () => {
        const { ctx, location } = load('/dashboard/', '');
        const data = await ctx[helper](res(400, { success: false, error: 'invalid_data' }));
        assert.strictEqual(data.error, 'invalid_data');
        assert.strictEqual(location.href, '/dashboard/');
    });
}

(async () => {
    let failed = 0;
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok -', name); }
        catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
    }
    process.exit(failed ? 1 : 0);
})();
