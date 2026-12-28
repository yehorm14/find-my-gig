/**
 * The instrument slide: puts the glass on the radio buttons and lets a drag, a tap on an instrument
 * and a swipe choose one. A choice made here reaches the form as an ordinary "change" event.
 */
document.addEventListener('DOMContentLoaded', function () {
    const stage = document.getElementById('stage');
    if (!stage) return;

    const wall = stage.querySelector('.wall');
    const track = stage.querySelector('.slide');
    const pane = stage.querySelector('.lens');
    const radios = Array.from(track.querySelectorAll('input'));
    const chosen = function () { return radios.findIndex(function (radio) { return radio.checked; }); };

    pane.hidden = false;
    const glass = new Glass(stage, stage.querySelector('canvas'), {
        colors: stagePictures.colors, art: stagePictures.art, paint: stagePictures.paint,
        tint: .06, top: function (width) { return width < 760 ? 62 : 96; },
        nav: document.getElementById('menu-button'),
    });
    glass.bind({ track: track, node: pane, index: chosen(), count: radios.length });

    function follow() {
        stage.toggleAttribute('data-picked', chosen() > 0);
        if (glass.slide.index === chosen()) return;
        glass.slide.index = chosen();
        if (!glass.drag) glass.place();
    }

    function choose(index) {
        const radio = radios[index];
        if (!radio || radio.checked) return;
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function focusChoice() {
        radios[chosen()].focus({ preventScroll: true });
    }

    track.addEventListener('change', follow);
    track.closest('form').addEventListener('filters-restored', follow);
    new MutationObserver(function () { glass.write(); }).observe(track, { childList: true, characterData: true, subtree: true });

    dragPane(pane, glass, choose, focusChoice);
    pressWall(wall, stage, glass, function (step) { choose(chosen() + step); focusChoice(); },
        function (index) { choose(index); focusChoice(); });
    showFocusForKeysOnly(stage);
});

function dragPane(pane, glass, choose, focusChoice) {
    pane.addEventListener('mousedown', function (event) {
        event.preventDefault();
        focusChoice();
    });
    pane.addEventListener('pointerdown', function (event) {
        if (event.button || !event.isPrimary) return;
        pane.setPointerCapture(event.pointerId);
        glass.grab(event.clientX);
    });
    pane.addEventListener('pointermove', function (event) {
        if (event.isPrimary && glass.drag) choose(glass.pull(event.clientX));
    });
    pane.addEventListener('pointerup', function (event) {
        if (event.isPrimary && glass.drag) choose(glass.drop());
    });
    pane.addEventListener('pointercancel', function (event) {
        if (event.isPrimary && glass.drag) choose(glass.cancel());
    });
}

function pressWall(wall, stage, glass, chooseNext, chooseInstrument) {
    const tapReach = 10;
    const swipeReach = 36;
    let pressedAt = null;

    const instrumentAt = function (event) {
        const box = stage.getBoundingClientRect();
        return glass.hit(event.clientX - box.left, event.clientY - box.top);
    };

    wall.addEventListener('pointerdown', function (event) {
        if (event.isPrimary) pressedAt = event.button || event.target.closest('a') ? null : event.clientX;
    });
    wall.addEventListener('pointermove', function (event) {
        if (event.pointerType === 'mouse') wall.style.cursor = instrumentAt(event) >= 0 ? 'pointer' : '';
    });
    wall.addEventListener('pointercancel', function () { pressedAt = null; });
    wall.addEventListener('pointerup', function (event) {
        if (pressedAt === null || !event.isPrimary) return;
        const moved = event.clientX - pressedAt;
        const instrument = instrumentAt(event);
        pressedAt = null;
        if (Math.abs(moved) > swipeReach) chooseNext(moved < 0 ? 1 : -1);
        else if (Math.abs(moved) < tapReach && instrument >= 0) chooseInstrument(instrument + 1);
    });
}

function showFocusForKeysOnly(stage) {
    const byKeys = function () { stage.dataset.keys = ''; };
    stage.addEventListener('keydown', byKeys, true);
    stage.addEventListener('keyup', byKeys, true);
    stage.addEventListener('pointerdown', function () { delete stage.dataset.keys; }, true);
}
