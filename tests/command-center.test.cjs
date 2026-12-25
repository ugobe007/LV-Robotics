const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    readCount,
    snapshot
} = require("../js/command-center.js");

function fixture(result) {
    const calls = [];

    const query = {
        eq(key, value) {
            calls.push([key, value]);
            return this;
        },
        then(resolve, reject) {
            return Promise.resolve(result)
                .then(resolve, reject);
        }
    };

    const client = {
        from(table) {
            calls.push(table);
            return {
                select(columns, options) {
                    assert.equal(columns, "*");
                    assert.equal(options.head, true);
                    assert.equal(options.count, "exact");
                    return query;
                }
            };
        }
    };

    return { client, calls };
}

test("valid count is preserved", async () => {
    const f = fixture({count: 25, error: null});
    assert.equal(await readCount(
        f.client, "members", null
    ), 25);
});

test("genuine zero is preserved", async () => {
    const f = fixture({count: 0, error: null});
    assert.equal(await readCount(
        f.client, "members", null
    ), 0);
});

test("failed query never becomes zero", async () => {
    const f = fixture({count: null, error: "denied"});
    assert.equal(await readCount(
        f.client, "members", null
    ), null);
});

test("invalid counts are rejected", async () => {
    for (const count of [null, -1, 1.5, "25"]) {
        const f = fixture({count});
        assert.equal(await readCount(
            f.client, "members", null
        ), null);
    }
});

test("unauthorized user cannot query metrics", async () => {
    const f = fixture({count: 10});
    await assert.rejects(
        snapshot(f.client, async () => false)
    );
    assert.equal(f.calls.length, 0);
});

test("all six metrics are returned", async () => {
    const f = fixture({count: 10, error: null});
    const result = await snapshot(
        f.client, async () => true
    );
    assert.equal(Object.keys(result).length, 6);
    assert.equal(result.approved, 10);
    assert.equal(result.optIns, 10);
    assert.ok(f.calls.some(
        x => Array.isArray(x) &&
        x[0] === "subscribed" && x[1] === true
    ));
});

test("revoked authorization discards results", async () => {
    const f = fixture({count: 10});
    let checks = 0;
    await assert.rejects(snapshot(
        f.client, async () => ++checks === 1
    ));
});
