(() => {
    "use strict";
    const SUPABASE_URL = 'https://ubanpswucfkdvixityoe.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InViYW5wc3d1Y2ZrZHZpeGl0eW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NDk2MjgsImV4cCI6MjA5NjQyNTYyOH0.KogBL-y8tq5VkAucR6WABmr6D3yLXlx1vNvRJu7FpPY';

    document.addEventListener("DOMContentLoaded", () => {
        const form = document.getElementById("membershipForm");
        const message = document.getElementById("formMessage");
        if (!form || !message) return;
        const submit = form.querySelector('button[type="submit"]');
        if (!submit) return;
        let client;
        let pending = false;
        const show = (type, detail) => {
            message.className = "form-message " + type;
            message.textContent = detail;
        };
        form.addEventListener("submit", async event => {
            event.preventDefault();
            if (!client || pending || !form.reportValidity()) return;
            pending = true;
            submit.disabled = true;
            show("success", "Submitting your membership form…");
            const data = new FormData(form);
            try {
                const payload = {
                    first_name: data.get("firstName"),
                    last_name: data.get("lastName"),
                    email: data.get("email"),
                    phone: data.get("phone"),
                    location: data.get("location"),
                    profile_photo_url: null,
                    experience_level: data.get("experience"),
                    interests: data.getAll("interests"),
                    bio: data.get("bio"),
                    skills: data.get("skills"),
                    linkedin_url: data.get("linkedin"),
                    github_url: data.get("github"),
                    referral_source: data.get("referral"),
                    email_consent: data.get("emailConsent") === "on",
                    privacy_consent: data.get("privacyConsent") === "on"
                };
                const { error } = await client.from("members").insert([payload]);
                if (error) throw error;
                show("success", "Membership form submitted.");
                window.location.assign("welcome.html");
            } catch {
                show("error", "We could not confirm your submission. Please contact info@lvrobotics.org for help.");
                pending = false;
                submit.disabled = false;
            }
        });
        try {
            if (typeof window.supabase?.createClient !== "function") throw new Error("Unavailable");
            client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
            show("", "");
            submit.disabled = false;
        } catch {
            show("error", "Online signup is temporarily unavailable. Please contact info@lvrobotics.org.");
        }
    });
})();
