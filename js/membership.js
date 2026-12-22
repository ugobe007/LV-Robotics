/* Signup is intentionally paused during account reconciliation. No API calls. */
(() => {
    "use strict";
    document.addEventListener("DOMContentLoaded", () => {
        const form = document.getElementById("membershipForm");
        if (!form) return;
        const submit = form.querySelector('button[type="submit"]');
        if (submit) submit.disabled = true;
        form.addEventListener("submit", event => event.preventDefault());
    });
})();
