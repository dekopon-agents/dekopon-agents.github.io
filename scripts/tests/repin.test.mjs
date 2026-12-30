import assert from "node:assert/strict";
import test from "node:test";
import { derivePin, refreshProviders } from "../repin.mjs";
import { checkRemoteRelease } from "../release-checks.mjs";
import { releaseSources } from "../release-sources.mjs";

const revision = "a".repeat(40);
const imageDigest = `sha256:${"e".repeat(64)}`;
const chartDigest = `sha256:${"b".repeat(64)}`;
const sdkIndex = "https://index.crates.io/de/ko/dekopon-provider-sdk";
const testkitIndex = `${sdkIndex}-testkit`;
const published = '{"vers":"1.2.3","yanked":false}\n';
const current = {
    release: { version: "1.2.2", tag: "v1.2.2" },
    sdk: { crate: "1.2.0", versions: { rust: "1.98.0", wasmTools: "1.259.0" }, interfaces: { provider: "dekopon:provider/provider-cli@0.3.0", stdio: "dekopon:stdio/streams@0.1.0", http: "dekopon:http/client@1.1.0" } }
};
const fixture = (changes = {}) => async (url) => {
    const responses = {
        [testkitIndex]: published,
        [sdkIndex]: published,
        "releases/tags/v1.2.3": { tag_name: "v1.2.3", published_at: "2026-09-28T23:30:00Z", draft: false, prerelease: false },
        "git/ref/tags/v1.2.3": { object: { type: "commit", sha: revision } },
        "charts/dekopon/Chart.yaml": 'version: 0.5.0\nappVersion: "1.2.3"\n',
        "token?": { token: "mock-public-pull-token" },
        "tags/list": { tags: ["0.3.0", "0.4.0", "0.6.0", "latest"] },
        "charts/dekopon/manifests/0.4.0": { config: { mediaType: "application/vnd.cncf.helm.config.v1+json", digest: chartDigest } },
        [`blobs/${chartDigest}`]: { name: "dekopon", version: "0.4.0", appVersion: "1.2.2" },
        "dekopon/manifests/v1.2.3": { body: {}, headers: { "docker-content-digest": imageDigest } },
        "rust-toolchain.toml": '[toolchain]\nchannel = "1.98.1"\n',
        "ci/toolchain.env": "WASM_TOOLS_VERSION=1.260.0\n",
        "crates/dekopon-provider-sdk/wit/provider.wit": "package dekopon:provider@0.4.0;\nworld provider-cli {\n}",
        "wit/stdio/stdio.wit": "package dekopon:stdio@0.1.0;\ninterface streams {\n}",
        "wit/http/http.wit": "package dekopon:http@1.1.0;\ninterface client {\n}",
        "contents/docs/gone.md": null,
        "contents/": {},
        ...changes
    };
    const key = Object.hasOwn(responses, url) ? url : Object.keys(responses).find((path) => url.includes(path));
    assert.ok(key, `unhandled fixture URL: ${url}`);
    const value = responses[key];
    if (value === null) return new Response("", { status: 404 });
    if (value.headers) return new Response(JSON.stringify(value.body), { status: 200, headers: value.headers });
    return new Response(typeof value === "string" ? value : JSON.stringify(value), { status: 200 });
};
const sources = (changes) => releaseSources({ request: fixture(changes), token: undefined });

const gh = {
    repo: "dekopon-provider-gh", release: "v1.2.2", guideRelease: "v1.0.0", manifestDigest: imageDigest,
    command: ["gh"], sources: { commit: revision }
};
const ghLatest = "https://api.github.com/repos/dekopon-agents/dekopon-provider-gh/releases/latest";
const today = new Date("2026-09-28T00:01:00Z");

test("a new provider release updates only its tag and the snapshot, keeping the guides pinned", async () => {
    const list = { snapshotDate: "1 September 2026", providers: [structuredClone(gh)] };
    const replies = sources({ [ghLatest]: { tag_name: "v1.2.3" } });
    assert.equal(await refreshProviders(list, replies, today), true);
    assert.deepEqual(list, { snapshotDate: "28 September 2026", providers: [{ ...gh, release: "v1.2.3" }] });
});
test("an unchanged provider release leaves the snapshot and guide pin alone", async () => {
    const list = { snapshotDate: "1 September 2026", providers: [structuredClone(gh)] };
    assert.equal(await refreshProviders(list, sources({ [ghLatest]: { tag_name: gh.release } }), today), false);
    assert.deepEqual(list, { snapshotDate: "1 September 2026", providers: [gh] });
});
test("an unreadable provider warns and keeps its row without blocking other releases", async (t) => {
    const warn = t.mock.method(console, "warn", () => {});
    const vm = { repo: "dekopon-provider-vm", release: "v2.0.0" };
    const list = { snapshotDate: "1 September 2026", providers: structuredClone([gh, vm]) };
    const replies = sources({
        [ghLatest]: null,
        "dekopon-provider-vm/releases/latest": { tag_name: "v2.0.1" }
    });
    assert.equal(await refreshProviders(list, replies, today), true);
    assert.deepEqual(list.providers, [gh, { ...vm, release: "v2.0.1" }]);
    assert.match(warn.mock.calls[0].arguments[0], /dekopon-provider-gh.*404.*Keeping v1\.2\.2/);
});
test("a missing release tag keeps the last snapshot and guide pin", async (t) => {
    const warn = t.mock.method(console, "warn", () => {});
    const list = { snapshotDate: "1 September 2026", providers: [structuredClone(gh)] };
    assert.equal(await refreshProviders(list, sources({ [ghLatest]: {} }), today), false);
    assert.deepEqual(list, { snapshotDate: "1 September 2026", providers: [gh] });
    assert.match(warn.mock.calls[0].arguments[0], /dekopon-provider-gh.*invalid release tag.*Keeping v1\.2\.2/);
});

test("a pin derives every field from the release and its publications", async () => {
    const { release, sdk } = await derivePin("v1.2.3", current, sources());
    assert.deepEqual(release, {
        version: "1.2.3", tag: "v1.2.3", date: "28 September 2026", dateShort: "28 Sep 2026", dateIso: "2026-09-28",
        revision, shortRevision: "aaaaaaa",
        url: "https://github.com/dekopon-agents/dekopon/releases/tag/v1.2.3",
        sourceUrl: `https://github.com/dekopon-agents/dekopon/tree/${revision}`,
        imageReference: "ghcr.io/dekopon-agents/dekopon:v1.2.3",
        installCommand: "docker pull ghcr.io/dekopon-agents/dekopon:v1.2.3",
        chart: { publishedVersion: "0.4.0", publishedAppVersion: "1.2.2", sourceVersion: "0.5.0", sourceAppVersion: "1.2.3" },
        imageDigest
    });
    assert.deepEqual(sdk, { crate: "1.2.3", versions: { rust: "1.98.1", wasmTools: "1.260.0" }, interfaces: { provider: "dekopon:provider/provider-cli@0.4.0", stdio: "dekopon:stdio/streams@0.1.0", http: "dekopon:http/client@1.1.0" } });
});
test("a skipped release pins the preceding shared SDK until publication catches up", async () => {
    const index = `{"vers":"1.2.2","yanked":false}
{"vers":"1.2.1","yanked":false}
{"vers":"1.2.4","yanked":false}
`;
    const pin = await derivePin("v1.2.3", current, sources({ [sdkIndex]: index, [testkitIndex]: index }));
    assert.equal(pin.sdk.crate, "1.2.2");
    const next = await derivePin("v1.2.3", pin, sources());
    assert.equal(next.sdk.crate, "1.2.3");
});
test("both crates must publish the version and neither may yank it", async () => {
    const shared = `{"vers":"1.1.9","yanked":false}
{"vers":"1.1.10","yanked":false}`;
    const partial = `${shared}\n{"vers":"1.2.2","yanked":true}`;
    const full = `${shared}\n{"vers":"1.2.2","yanked":false}\n${published}`;
    for (const [sdk, testkit] of [[partial, full], [full, partial]]) {
        const pin = await derivePin("v1.2.3", current, sources({ [sdkIndex]: sdk, [testkitIndex]: testkit }));
        assert.equal(pin.sdk.crate, "1.1.10");
    }
});
test("an unreadable index warns and keeps the SDK pin while core advances", async (t) => {
    const warn = t.mock.method(console, "warn", () => {});
    for (const response of [{ [testkitIndex]: null }, { [sdkIndex]: '{"vers":"1.2.3"}' }]) {
        const pin = await derivePin("v1.2.3", current, sources(response));
        assert.equal(pin.release.version, "1.2.3");
        assert.equal(pin.sdk.crate, current.sdk.crate);
    }
    assert.equal(warn.mock.callCount(), 2);
    assert.match(warn.mock.calls[0].arguments[0], /testkit.*404.*Keeping.*1\.2\.0/);
    assert.match(warn.mock.calls[1].arguments[0], /invalid index entry.*Keeping.*1\.2\.0/);
});
test("a pin stops if neither crate shares an unyanked version with the other", async () => {
    const indexes = sources({ [testkitIndex]: '{"vers":"1.2.3","yanked":true}' });
    await assert.rejects(derivePin("v1.2.3", current, indexes), /no shared, unyanked.*1\.2\.3/);
});
test("an unchanged chart keeps the chart published before the release, never a later one", async () => {
    const { release } = await derivePin("v1.2.3", current, sources());
    assert.equal(release.chart.publishedVersion, "0.4.0");
});
test("a pin never moves backwards", async () => {
    await assert.rejects(derivePin("v1.2.3", { ...current, release: { version: "1.3.0", tag: "v1.3.0" } }, sources()), /backwards/);
});
test("a prerelease is never pinned", async () => {
    await assert.rejects(derivePin("v1.2.3", current, sources({ "releases/tags/v1.2.3": { tag_name: "v1.2.3", published_at: "2026-09-28T23:30:00Z", prerelease: true } })), /prerelease/);
});
test("a renamed SDK interface stops the pin", async () => {
    await assert.rejects(derivePin("v1.2.3", current, sources({ "wit/http/http.wit": "package dekopon:http@2.0.0;\ninterface fetcher {\n}" })), /no longer defines client/);
});
test("a missing pinned source path is reported", async () => {
    assert.equal(await sources().pathExists(revision, "docs/gone.md"), false);
    assert.equal(await sources().pathExists(revision, "docs/deploy.md"), true);
});
test("the remote check rejects an image digest that differs from the registry", async () => {
    const { release, sdk } = await derivePin("v1.2.3", current, sources());
    const request = fixture({
        "releases/latest": { tag_name: "v1.2.3", published_at: "2026-09-28T23:30:00Z" },
        "dekopon/manifests/v1.2.3": { body: {}, headers: { "docker-content-digest": `sha256:${"f".repeat(64)}` } },
        "Formula/dekopon.rb": 'url "https://github.com/dekopon-agents/dekopon/releases/download/v1.2.3/dekopon-1.2.3-aarch64-apple-darwin.tar.gz"'
    });
    const failures = await checkRemoteRelease(release, sdk, { request, token: undefined });
    assert.equal(failures.length, 1);
    assert.match(failures[0], /image v1\.2\.3 is sha256:f+, not pinned sha256:e+/);
});
