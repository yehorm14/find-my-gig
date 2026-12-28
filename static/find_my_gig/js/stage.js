/**
 * Colours of the stage and the pictures made from the drawings in art.js.
 * An instrument is "lit" when it is picked and "dim" when it falls back into the wall.
 */
const stagePictures = (function () {
    const COLORS = { Wall: '#2f9f70', BeamC: '#55bb8d', FloorC: '#14201a', Ink: '#ffffff' };
    const LIT = { ink: '#14201a', a: '#f2a63a', w: '#fbfaf4', c: '#e3bf4b', line: '#8d8a7c' };
    const DIM = { ink: '#1f7450', a: '#24825a', w: '#278a60', c: '#24825a', line: '#1f7450' };
    const ORDER = ['Keys/Synth', 'Bass', 'Vocals', 'Drums', 'Guitar'];

    const tint = (svg, set) => svg.replace(/var\(--c-(\w+)\)/g, (_, name) => set[name]);

    function draw(kind, items, [x, y, w, h], width, height) {
        const shapes = items.map(item =>
            `<g transform="translate(${item.x} ${item.y}) scale(${item.u})">${tint(item.svg, kind === 'lit' ? LIT : DIM)}</g>`);
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="none">${shapes.join('')}</svg>`;
    }

    return {
        colors: COLORS,
        art: ORDER.map(value => instrumentArt[value]),
        paint: (...picture) => 'data:image/svg+xml,' + encodeURIComponent(draw(...picture)),
        still(value) {
            const { vb, svg } = instrumentArt[value];
            return draw('lit', [{ svg, x: 0, y: 0, u: 1 }], vb, vb[2], vb[3]);
        },
    };
})();
