(function (root) {
    "use strict";

    let revision = 0;
    let page = 0;
    let client = null;
    let authorize = null;

    const get = id => document.getElementById(id);

    function clear() {
        revision++;
        page = 0;
        client = null;
        authorize = null;

        const panel = get("community-directory");
        if (panel) panel.replaceChildren();
    }

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function button(text, handler) {
        const node = element("button", text, "cc-secondary");
        node.type = "button";
        node.addEventListener("click", handler);
        return node;
    }

    async function mount(db, checkAdmin) {
        clear();

        client = db;
        authorize = checkAdmin;

        const panel = get("community-directory");
        if (!panel) return;

        const owner = revision;

        if (!await authorize() || owner !== revision) {
            return;
        }

        panel.innerHTML = `
          <div class="cd-directory">
            <div class="cc-panel">
              <h2>Community Directory</h2>
              <p>Manage your LV Robotics community.</p>

              <div class="cd-metrics">
                <div class="cd-metric">
                  <span>Community members</span>
                  <strong id="cdTotal">—</strong>
                </div>
                <div class="cd-metric">
                  <span>With email</span>
                  <strong id="cdEmail">—</strong>
                </div>
                <div class="cd-metric">
                  <span>Without email</span>
                  <strong id="cdNoEmail">—</strong>
                </div>
              </div>

              <form id="cdSearchForm" class="cd-toolbar">
                <input id="cdSearch" type="search"
                  maxlength="100"
                  aria-label="Search community members"
                  placeholder="Search name, email or Meetup ID">

                <select id="cdFilter"
                  aria-label="Filter community members">
                  <option value="all">All members</option>
                  <option value="email">With email</option>
                  <option value="no-email">Without email</option>
                </select>

                <button class="cc-primary"
                  type="submit">Search</button>
              </form>

              <p id="cdStatus" role="status"></p>

              <div class="cd-table-wrap">
                <table class="cd-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Email</th>
                      <th>Joined Meetup</th>
                      <th>Profile</th>
                    </tr>
                  </thead>
                  <tbody id="cdRows"></tbody>
                </table>
              </div>

              <div class="cd-pagination">
                <button id="cdPrevious"
                  class="cc-secondary" disabled>
                  Previous
                </button>
                <span id="cdPage"></span>
                <button id="cdNext"
                  class="cc-secondary" disabled>
                  Next
                </button>
              </div>

              <div id="cdProfile" class="cd-profile"
                hidden></div>

              <p class="cc-note">
                Directory access is restricted to verified
                super administrators. Email availability
                does not establish communication consent.
              </p>
            </div>
          </div>`;

        let request = 0;
        let profileRequest = 0;

        const active = () => owner === revision;

        const permitted = async () =>
            active() && await checkAdmin() && active();

        function fail() {
            if (!active()) return;
            clear();
            panel.append(element(
                "p",
                "Directory unavailable. Verify administrator access."
            ));
        }

        async function showProfile(contact) {
            const ticket = ++profileRequest;
            const target = get("cdProfile");

            target.replaceChildren();
            target.hidden = false;
            target.append(element("p", "Checking permissions…"));

            try {
                const history =
                    await root.LVCommunityDirectory.permissions(
                        db, permitted, contact.id
                    );

                if (!active() || ticket !== profileRequest) return;

                if (!Array.isArray(history)) {
                    throw Error("invalid_history");
                }

                target.replaceChildren();

                target.append(
                    element("h3", contact.display_name || "Member"),
                    element("p", "Meetup ID: " + contact.meetup_member_id),
                    element("p", "Email: " + (contact.email || "Unavailable")),
                    element("p", "Joined: " + (contact.joined_group_on || "Unknown")),
                    element("h3", "Communication permission history")
                );

                if (!history.length) {
                    target.append(element(
                        "p", "No permission evidence available."
                    ));
                }

                for (const entry of history) {
                    target.append(element(
                        "p",
                        entry.channel + ": " + entry.status +
                        " · " + entry.recorded_at
                    ));
                }

                target.append(button("Close profile", () => {
                    profileRequest++;
                    target.replaceChildren();
                    target.hidden = true;
                }));

            } catch {
                fail();
            }
        }

        async function load(nextPage = 0) {
            if (!active()) return;

            const ticket = ++request;
            profileRequest++;

            get("cdRows").replaceChildren();
            get("cdProfile").replaceChildren();
            get("cdProfile").hidden = true;
            get("cdPrevious").disabled = true;
            get("cdNext").disabled = true;
            get("cdPage").textContent = "";
            get("cdStatus").textContent = "Loading community members…";

            try {
                const result =
                    await root.LVCommunityDirectory.list(
                        db, permitted, {
                            page: nextPage,
                            search: get("cdSearch").value,
                            filter: get("cdFilter").value
                        }
                    );

                if (!active() || ticket !== request) return;

                page = result.page;

                for (const contact of result.rows) {
                    const row = element("tr");

                    row.append(
                        element("td", contact.display_name || "Unnamed"),
                        element("td", contact.email || "Unavailable"),
                        element("td", contact.joined_group_on || "Unknown")
                    );

                    const action = element("td");

                    action.append(button(
                        "View profile",
                        () => showProfile(contact)
                    ));

                    row.append(action);
                    get("cdRows").append(row);
                }

                const start = result.rows.length
                    ? page * result.pageSize + 1 : 0;

                const end = page * result.pageSize +
                    result.rows.length;

                get("cdPage").textContent =
                    start + "–" + end + " of " + result.count;

                get("cdPrevious").disabled = page === 0;
                get("cdNext").disabled = end >= result.count;

                get("cdStatus").textContent = result.count
                    ? result.count + " matching members"
                    : "No matching members.";

            } catch (error) {
                if (!active() || ticket !== request) return;

                if (error.message === "invalid_search") {
                    get("cdStatus").textContent =
                        "Please use a simpler search without special characters.";
                    return;
                }

                fail();
            }
        }

        get("cdSearchForm").addEventListener("submit", event => {
            event.preventDefault();
            load(0);
        });

        get("cdFilter").addEventListener("change", () => load(0));

        get("cdPrevious").addEventListener("click", () =>
            load(Math.max(0, page - 1))
        );

        get("cdNext").addEventListener("click", () =>
            load(page + 1)
        );

        try {
            const totals =
                await root.LVCommunityDirectory.summary(db, permitted);

            if (!active()) return;

            get("cdTotal").textContent = totals.total.toLocaleString();
            get("cdEmail").textContent = totals.email.toLocaleString();
            get("cdNoEmail").textContent = totals.noEmail.toLocaleString();

            await load(0);

        } catch {
            fail();
        }
    }

    root.LVCommunityDirectoryUI = Object.freeze({
        mount,
        clear
    });

})(globalThis);
