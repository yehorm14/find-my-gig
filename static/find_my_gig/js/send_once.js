/** A form marked data-send-once is sent once, however often its button is pressed. */
document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('form[data-send-once]').forEach(function (form) {
        let isSent = false;
        form.addEventListener('submit', function (event) {
            if (isSent) event.preventDefault();
            isSent = true;
        });
        window.addEventListener('pageshow', function () { isSent = false; });
    });
});
