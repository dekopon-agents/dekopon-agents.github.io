import { appendFile, readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { compareSemver, releaseSources, repository, semver, witPackage, witPaths } from "./release-sources.mjs";

const dataFile = (name) => new URL(`../src/_data/${name}.json`, import.meta.url);
const providersFile = new URL("../providers.json", import.meta.url);
const formatDate = (date, month = "long") =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month, year: "numeric", timeZone: "UTC" }).format(date);

export async function refreshProviders(list, sources, now = new Date()) {
    let changed = false;
    for (const provider of list.providers) {
        try {
            const { tag_name: tag } = await sources.latestRelease(`dekopon-agents/${provider.repo}`);
            if (typeof tag !== "string" || !tag.startsWith("v") || !semver.test(tag.slice(1))) throw new Error("invalid release tag");
            if (tag === provider.release) continue;
            console.log(`${provider.repo}: ${provider.release} -> ${tag}`);
            provider.release = tag;
            changed = true;
        } catch (error) {
            console.warn(`Could not read ${provider.repo}: ${error.message}. Keeping ${provider.release}.`);
        }
    }
    if (changed) list.snapshotDate = formatDate(now);
    return changed;
}

export async function derivePin(tag, current, sources) {
    const published = await sources.release(tag);
    if (published.draft || published.prerelease) throw new Error(`${tag} is a draft or prerelease`);
    const version = tag.replace(/^v/, "");
    if (compareSemver(version, current.release.version) < 0) {
        throw new Error(`refusing to move the pin backwards from ${current.release.tag} to ${tag}`);
    }
    const revision = await sources.tagCommit(tag);
    if (!revision) throw new Error(`tag ${tag} does not resolve to a commit`);
    const [sourceChart, imageDigest, toolchain] = await Promise.all([
        sources.sourceChart(revision),
        sources.imageDigest(tag),
        sources.toolchain(revision)
    ]);
    if (!toolchain.rust || !toolchain.wasmTools) throw new Error(`could not read the Rust or wasm-tools pin at ${tag}`);
    // A release that left the chart alone keeps the chart published before it.
    const chartVersion = await sources.latestPublishedChartVersion(sourceChart.version);
    const publishedChart = await sources.publishedChart(chartVersion);
    const interfaces = Object.fromEntries(await Promise.all(Object.keys(witPaths).map(async (name) => {
        const wit = await sources.wit(revision, name);
        const item = current.sdk.interfaces?.[name]?.match(/\/([\w-]+)@/)?.[1];
        if (!item || !(wit.includes(`interface ${item} {`) || wit.includes(`world ${item} {`))) {
            throw new Error(`${witPaths[name]} at ${tag} no longer defines ${item}`);
        }
        return [name, `${witPackage(wit).replace(/@.*/, "")}/${item}@${witPackage(wit).split("@")[1]}`];
    })));
    const dateIso = published.published_at.slice(0, 10);
    const date = new Date(`${dateIso}T00:00:00Z`);
    const imageReference = `ghcr.io/${repository}:${tag}`;
    const release = {
        version,
        tag,
        date: formatDate(date),
        dateShort: formatDate(date, "short").replace("Sept", "Sep"),
        dateIso,
        revision,
        shortRevision: revision.slice(0, 7),
        url: `https://github.com/${repository}/releases/tag/${tag}`,
        sourceUrl: `https://github.com/${repository}/tree/${revision}`,
        imageReference,
        installCommand: `docker pull ${imageReference}`,
        chart: {
            publishedVersion: publishedChart.version,
            publishedAppVersion: publishedChart.appVersion,
            sourceVersion: sourceChart.version,
            sourceAppVersion: sourceChart.appVersion
        },
        imageDigest
    };
    let crate;
    try {
        crate = await sources.latestPublishedSdkVersion(version);
    } catch (error) {
        if (!current.sdk.crate) throw error;
        crate = current.sdk.crate;
        console.warn(`Could not read the crates.io SDK indexes: ${error.message}. Keeping SDK ${crate}.`);
    }
    if (!crate) throw new Error(`crates.io lists no shared, unyanked SDK and testkit version at or below ${version}`);
    return { release, sdk: { crate, versions: { rust: toolchain.rust, wasmTools: toolchain.wasmTools }, interfaces } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const flag = process.argv.indexOf("--tag");
    const sources = releaseSources();
    const tag = flag > 0 ? process.argv[flag + 1] : (await sources.latestRelease()).tag_name;
    const current = {
        release: JSON.parse(await readFile(dataFile("release"), "utf8")),
        sdk: JSON.parse(await readFile(dataFile("providerSdk"), "utf8"))
    };
    const next = await derivePin(tag, current, sources);
    const coreChanged = JSON.stringify(next) !== JSON.stringify(current);
    if (coreChanged) {
        await writeFile(dataFile("release"), `${JSON.stringify(next.release, null, 2)}\n`);
        await writeFile(dataFile("providerSdk"), `${JSON.stringify(next.sdk, null, 2)}\n`);
    }
    console.log(coreChanged ? `pinned ${current.release.tag} -> ${tag}` : `already pinned ${tag}`);
    const list = JSON.parse(await readFile(providersFile, "utf8"));
    const providersChanged = await refreshProviders(list, sources);
    if (providersChanged) await writeFile(providersFile, `${JSON.stringify(list, null, 2)}\n`);
    const changed = coreChanged || providersChanged;
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\ntag=${tag}\n`);
}
