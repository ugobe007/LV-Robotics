/* Client-only inquiry drafts. No fetch, storage, submission, or delivery claim. */
(() => {
    "use strict";
    const RECIPIENTS = Object.freeze({ contact: "info@lvrobotics.org", sponsorship: "partnerships@lvrobotics.org" });
    const TOPICS = Object.freeze({
        "lv-2500": "LV Robotics — Bronze ($2,500)",
        "lv-5000": "LV Robotics — Silver ($5,000)",
        "lv-10000": "LV Robotics — Gold ($10,000)",
        "lv-25000": "LV Robotics — Platinum ($25,000)",
        "lv-custom": "LV Robotics — Not sure yet",
        "hackathon": "Hack-a-thon sponsorship"
    });
    function buildDraft(kind, data) {
        if (!Object.hasOwn(RECIPIENTS, kind)) throw new Error("Unknown inquiry type");
        const field = key => String(data.get(key) ?? "").trim();
        const single = key => field(key).replace(/[\r\n\u0000-\u001f\u007f]/g, " ");
        const name = single("name");
        const email = single("email");
        const subject = kind === "contact" ? "LV Robotics inquiry: " + single("subject") : "LV Robotics sponsorship inquiry";
        if (!name || !email || (kind === "contact" && (!single("subject") || !field("message"))) ||
            (kind === "sponsorship" && !single("organization"))) throw new Error("Complete the required fields");
        const lines = kind === "contact" ?
            ["Name: " + name, "Reply email: " + email, "", field("message")] :
            ["Organization: " + single("organization"), "Contact: " + name, "Reply email: " + email,
             "Phone: " + single("phone"), "Sponsorship interest: " + (Object.hasOwn(TOPICS, field("type")) ? TOPICS[field("type")] : "Not specified"),
             "", field("message")];
        const uri = "mailto:" + RECIPIENTS[kind] + "?subject=" + encodeURIComponent(subject) +
            "&body=" + encodeURIComponent(lines.join("\r\n"));
        if (uri.length > 4000) throw new Error("Your draft is too long for an email link. Copy the details into a new email instead.");
        return uri;
    }
    function wire(form) {
        const submit = form.querySelector('button[type="submit"]');
        const ready = form.querySelector("[data-inquiry-draft]");
        const status = form.querySelector("[data-inquiry-status]");
        if (!submit || !ready || !status) return;
        const invalidate = () => {
            ready.hidden = true;
            ready.removeAttribute("href");
            status.textContent = "";
        };
        form.addEventListener("input", invalidate);
        form.addEventListener("change", invalidate);
        form.addEventListener("submit", event => {
            event.preventDefault();
            invalidate();
            if (!form.reportValidity()) return;
            try {
                ready.href = buildDraft(form.dataset.inquiry, new FormData(form));
                ready.hidden = false;
                status.textContent = "Draft prepared. Select Open email app, review the message and send it yourself. Nothing has been sent.";
            } catch (err) {
                status.textContent = err.message;
            }
        });
        submit.disabled = false;
    }
    if (typeof module !== "undefined" && module.exports) module.exports = { buildDraft };
    if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", () => {
        document.querySelectorAll("form[data-inquiry]").forEach(wire);
    });
})();
