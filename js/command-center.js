(function (root) {
    "use strict";

    const metrics = [
        ["profiles", "members", null],
        ["approved", "member_approvals",
            ["decision", "approved"]],
        ["declined", "member_approvals",
            ["decision", "declined"]],
        ["events", "events", null],
        ["posts", "posts", null],
        ["optIns", "newsletter_preferences",
            ["subscribed", true]]
    ];

    async function readCount(client, table, filter) {
        try {
            let query = client.from(table)
                .select("*", {
                    count: "exact",
                    head: true
                });

            if (filter) {
                query = query.eq(filter[0], filter[1]);
            }

            const result = await query;

            if (result.error ||
                !Number.isSafeInteger(result.count) ||
                result.count < 0) {
                return null;
            }

            return result.count;
        } catch {
            return null;
        }
    }

    async function snapshot(client, authorize) {
        if (!await authorize()) {
            throw Error("admin_required");
        }

        const entries = await Promise.all(
            metrics.map(async ([key, table, filter]) =>
                [key, await readCount(
                    client, table, filter
                )]
            )
        );

        if (!await authorize()) {
            throw Error("admin_required");
        }

        return Object.fromEntries(entries);
    }

    const api = Object.freeze({
        readCount,
        snapshot
    });

    if (typeof module === "object" && module.exports) {
        module.exports = api;
    }

    if (root.document) {
        root.LVCommandCenter = api;
    }
})(globalThis);
