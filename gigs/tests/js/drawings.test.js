const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const site = path.join(__dirname, '..', '..', '..', 'static', 'find_my_gig');
const files = { 'Keys/Synth': 'keys', Bass: 'bass', Vocals: 'vocals', Drums: 'drums', Guitar: 'guitar' };

const ctx = vm.createContext({});
for (const file of ['art.js', 'stage.js']) vm.runInContext(fs.readFileSync(path.join(site, 'js', file), 'utf8'), ctx);
const pictures = vm.runInContext('stagePictures', ctx);

for (const [value, name] of Object.entries(files)) {
    const file = path.join(site, 'images', 'instruments', `${name}.svg`);
    const drawn = pictures.still(value) + '\n';
    if (process.argv.includes('--write')) fs.writeFileSync(file, drawn);
    assert.ok(!drawn.includes('var('), `${name} has every colour`);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), drawn,
        `${name}.svg is not the drawing in art.js. Run: node gigs/tests/js/drawings.test.js --write`);
    console.log('ok -', name);
}
