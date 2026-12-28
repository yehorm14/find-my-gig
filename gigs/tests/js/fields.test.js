const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig', 'js');

function load(fields) {
    const listeners = {};
    const byId = {};
    const document = { activeElement: null, getElementById: id => byId[id] || null };
    const element = more => ({
        attributes: {}, dataset: {}, value: '', type: 'text', visible: true, validity: { typeMismatch: false },
        getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; },
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; },
        getClientRects() { return this.visible ? [{}] : []; },
        focus() { document.activeElement = this; },
        ...more,
    });
    const elements = fields.map(({ hint, ...field }) => {
        const input = element({ id: 'id_' + field.name, ...field });
        if (hint) input.attributes['aria-describedby'] = input.id + '_helptext';
        byId[input.id + '_error'] = { id: input.id + '_error', textContent: '', hidden: true };
        return input;
    });
    elements.push(element({ id: 'radio-musician', name: 'user_type' }), element({ name: 'csrfmiddlewaretoken' }));
    fields.forEach((field, index) => { elements[field.name] = elements[index]; });
    const label = { hidden: true };
    const box = { checked: false, closest: () => label, addEventListener(type, fn) { this.change = fn; } };
    const form = {
        elements,
        addEventListener(type, fn) { this.onsubmit = fn; },
        querySelectorAll: selector => elements.filter(input => (
            selector === 'input[type=email]' ? input.type === 'email' : input.autocomplete === 'new-password')),
        submit() {
            const event = { stopped: false, preventDefault() { this.stopped = true; } };
            this.onsubmit(event);
            return event.stopped;
        },
    };
    box.form = form;
    document.addEventListener = (type, fn) => { listeners[type] = fn; };
    document.querySelectorAll = selector => ({ 'form[data-check]': [form], '[data-show-password]': [box] })[selector];
    const context = vm.createContext({ document });
    for (const file of ['fields.js', 'auth.js']) {
        vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), context);
    }
    listeners.DOMContentLoaded();
    const field = name => elements[name];
    const error = name => byId['id_' + name + '_error'];
    const type = (name, value) => { field(name).value = value; listeners.input({ target: field(name) }); };
    return { context, document, form, field, error, type, box, label };
}

const signIn = () => load([
    { name: 'username', dataset: { required: 'Enter your username.' } },
    { name: 'password', type: 'password', dataset: { required: 'Enter your password.' } },
]);
const signUp = (values = {}) => load([
    { name: 'band_name', dataset: { required: 'Name the band.' }, value: 'Rockers' },
    { name: 'email', type: 'email', dataset: { required: 'Enter your email address.' }, value: 'a@b.example' },
    { name: 'password1', hint: true, autocomplete: 'new-password', dataset: { required: 'Enter a password.' }, value: 'Long-enough-1' },
    { name: 'password2', autocomplete: 'new-password', dataset: { required: 'Enter it again.' }, value: 'Long-enough-1' },
].map(field => ({ ...field, ...values[field.name] })));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a complete form is sent', () => {
    assert.strictEqual(signUp().form.submit(), false);
});

test('empty fields are explained and focus goes to the first', () => {
    const page = signIn();
    assert.strictEqual(page.form.submit(), true);
    assert.strictEqual(page.error('username').textContent, 'Enter your username.');
    assert.strictEqual(page.error('username').hidden, false);
    assert.strictEqual(page.field('username').attributes['aria-invalid'], 'true');
    assert.strictEqual(page.field('username').attributes['aria-describedby'], 'id_username_error');
    assert.strictEqual(page.document.activeElement, page.field('username'));
    page.type('username', 'me');
    page.form.submit();
    assert.strictEqual(page.document.activeElement, page.field('password'));
});

test('typing takes the error away, and the hint stays connected', () => {
    const page = signUp({ password1: { value: 'short' }, password2: { value: 'short' } });
    page.form.submit();
    page.form.submit();
    assert.strictEqual(page.field('password1').attributes['aria-describedby'], 'id_password1_helptext id_password1_error');
    page.type('password1', 'shorter');
    assert.strictEqual(page.error('password1').hidden, true);
    assert.ok(!('aria-invalid' in page.field('password1').attributes));
    assert.strictEqual(page.field('password1').attributes['aria-describedby'], 'id_password1_helptext');
});

test('a field that is not shown is not asked for', () => {
    assert.strictEqual(signUp({ band_name: { value: '', visible: false } }).form.submit(), false);
    assert.strictEqual(signUp({ band_name: { value: '  ' } }).form.submit(), true);
});

test('wrong email addresses and passwords that differ are explained', () => {
    const page = signUp({ email: { value: 'nope', validity: { typeMismatch: true } }, password2: { value: 'Other-one-12' } });
    assert.strictEqual(page.form.submit(), true);
    assert.strictEqual(page.error('email').textContent, 'Enter a valid email address.');
    assert.match(page.error('password2').textContent, /match/);
    assert.strictEqual(page.error('password1').hidden, true);
});

test('an empty password says so instead of too short', () => {
    const page = signUp({ password1: { value: '' }, password2: { value: '' } });
    page.form.submit();
    assert.strictEqual(page.error('password1').textContent, 'Enter a password.');
    assert.strictEqual(page.error('password2').textContent, 'Enter it again.');
});

test('messages from a server answer can be shown the same way', () => {
    const page = signUp();
    assert.strictEqual(page.context.showFieldErrors(page.form, { email: 'Taken.' }), true);
    assert.strictEqual(page.error('email').textContent, 'Taken.');
    assert.strictEqual(page.context.showFieldErrors(page.form, {}), false);
    assert.strictEqual(page.error('email').hidden, true);
});

test('the show password box appears with the script and works both ways', () => {
    const page = signIn();
    assert.strictEqual(page.label.hidden, false);
    page.box.checked = true;
    page.box.change();
    assert.strictEqual(page.field('password').type, 'text');
    page.box.checked = false;
    page.box.change();
    assert.strictEqual(page.field('password').type, 'password');
});

let failed = 0;
for (const [name, fn] of tests) {
    try {
        fn();
        console.log('ok   ' + name);
    } catch (error) {
        failed++;
        console.log('FAIL ' + name + '\n' + error.stack);
    }
}
process.exit(failed ? 1 : 0);
