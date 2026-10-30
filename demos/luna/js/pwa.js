/* ========================================
   PWA REGISTRATION
========================================= */

if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
        navigator.serviceWorker.register("./sw.js").catch(
            function () {
                /* The website continues to work without PWA support. */
            }
        );
    });
}
