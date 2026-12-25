(function (root) {
    "use strict";

    const PAGE_SIZE = 25;
    const fields = [
        "id", "meetup_member_id", "display_name",
        "email", "joined_group_on", "source"
    ].join(",");

    async function guarded(authorize, operation) {
        if (!await authorize()) {
            throw Error("admin_required");
        }

        const result = await operation();

        if (!await authorize()) {
            throw Error("admin_required");
        }

        if (result.error) {
            throw Error("directory_unavailable");
        }

        return result;
    }

    async function list(client, authorize, options = {}) {
        const page = options.page ?? 0;
        const filter = options.filter ?? "all";
        const search = String(options.search ?? "").trim();

        if (!Number.isSafeInteger(page) || page < 0) {
            throw Error("invalid_page");
        }

        if (!["all", "email", "no-email"].includes(filter)) {
            throw Error("invalid_filter");
        }

        // Restrict PostgREST filter syntax.
        if (search.length > 100 ||
            /[(),.*%_\\"]/u.test(search)) {
            throw Error("invalid_search");
        }

        const result = await guarded(authorize, async () => {
            let query = client.from("community_contacts")
                .select(fields, { count: "exact" });

            if (filter === "email") {
                query = query.not("email", "is", null);
            }

            if (filter === "no-email") {
                query = query.is("email", null);
            }

            if (search) {
                query = query.or(
                    `display_name.ilike.*${search}*,` +
                    `email.ilike.*${search}*,` +
                    `meetup_member_id.ilike.*${search}*`
                );
            }

            return await query
                .order("display_name", { ascending: true })
                .order("id", { ascending: true })
                .range(
                    page * PAGE_SIZE,
                    page * PAGE_SIZE + PAGE_SIZE - 1
                );
        });

        if (!Array.isArray(result.data) ||
            !Number.isSafeInteger(result.count) ||
            result.count < 0) {
            throw Error("invalid_response");
        }

        return {
            rows: result.data,
            count: result.count,
            page,
            pageSize: PAGE_SIZE
        };
    }

    async function permissions(client, authorize, id) {
        if (!/^[0-9a-f-]{36}$/i.test(id)) {
            throw Error("invalid_contact");
        }

        const result = await guarded(authorize, async () =>
            await client.from("community_permissions")
                .select("channel,status,recorded_at")
                .eq("contact_id", id)
                .order("recorded_at", { ascending: false })
                .order("id", { ascending: false })
                .limit(100)
        );

        return result.data;
    }

    async function summary(client, authorize) {
        const count = async (filter) => {
            const result = await guarded(authorize, async () => {
                let q = client.from("community_contacts")
                    .select("id", {
                        count: "exact",
                        head: true
                    });

                if (filter === "email") {
                    q = q.not("email", "is", null);
                }

                if (filter === "no-email") {
                    q = q.is("email", null);
                }

                return await q;
            });

            if (!Number.isSafeInteger(result.count) ||
                result.count < 0) {
                throw Error("invalid_count");
            }

            return result.count;
        };

        const [total, email, noEmail] = await Promise.all([
            count("all"),
            count("email"),
            count("no-email")
        ]);

        if (!await authorize()) {
            throw Error("admin_required");
        }

        return { total, email, noEmail };
    }

    const api = Object.freeze({
        list,
        permissions,
        summary,
        PAGE_SIZE
    });

    if (typeof module === "object" && module.exports) {
        module.exports = api;
    }

    if (root.document) {
        root.LVCommunityDirectory = api;
    }
})(globalThis);
