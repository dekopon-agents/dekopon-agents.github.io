export const names = ["Shell Surf", "Broker Reef", "Review Rooftop"];
export const pipe = ["cat stdin", "filter green", "emit checks"];
export const validPipe = parts => parts.length === pipe.length && pipe.every((part, i) => parts[i] === part);

// A digit gives the height of a landing. Modifiers add a spike (*) or a long jump (>).
export const course = [
    { stage: 0, layout: "0012101", task: "Collect stdout to build a pipe", pipe: true },
    { stage: 0, layout: "01*12321*0", task: "Read the PR diff", grant: ["Read", "PR #42/diff", 10] },
    { stage: 0, layout: "00>012>21*0", task: "Read the build log", grant: ["Read", "build/log", 30], check: "Build" },
    { stage: 1, layout: "012*21>12*3", task: "Read the test results", grant: ["Read", "tests/report", 15] },
    { stage: 1, layout: "01>12*322>20", task: "Post a test summary", grant: ["Write", "PR #42/comment", 10] },
    { stage: 1, layout: "0123>321*1>1", task: "Read the status", grant: ["Read", "PR #42/status", 20] },
    { stage: 1, layout: "01*2>232*1>12", task: "Publish the test check", grant: ["Write", "PR #42/check", 15], check: "Test" },
    { stage: 2, layout: "012*321>12", task: "Route a request to Jo", grant: ["Write", "Jo/inbox", 10] },
    { stage: 2, layout: "01>12*32>210", task: "Catch Jo between rounds", reviewer: "Jo" },
    { stage: 2, layout: "01*23>3212*3", task: "Route a request to Kit", grant: ["Write", "Kit/inbox", 10] },
    { stage: 2, layout: "012>21*23>32", task: "Reach Kit’s monitor", reviewer: "Kit" }
];

export function platforms(index) {
    const result = [];
    let x = 0;
    for (const token of course[index].layout.match(/\d\*?>?/g)) {
        const width = token.includes("*") ? 228 : 166 + (index + result.length) % 3 * 18;
        const gap = token.includes(">") ? 110 : 42 + (index + result.length) % 3 * 7;
        result.push({ x, y: 213 - Number(token[0]) * 23, width, end: x + width, gap,
            spike: token.includes("*") ? x + 114 : null });
        x += width + gap;
    }
    return result;
}

export function cards(index) {
    const [mode, target, seconds] = course[index].grant;
    const options = [
        [mode, target, seconds],
        ["Read + write", "All endpoints", 3600],
        mode === "Write" ? ["Read", target, seconds] : [mode, target, seconds - 5]
    ];
    const offset = index % 3;
    return options.slice(offset).concat(options.slice(0, offset));
}

export function evaluate([mode, target, seconds], [access, scope, duration]) {
    if ((mode !== access && access !== "Read + write") ||
        (scope !== target && scope !== "All endpoints") || duration < seconds) return "denied";
    return mode === access && scope === target && duration === seconds ? "narrow" : "broad";
}

export function run() {
    return { index: 0, seconds: 0, broad: 0, narrow: 0, checks: new Set(), approvals: new Set() };
}

export function sandbox() {
    return { fragments: [], grant: null, parts: [] };
}

export function canMerge(state) {
    return state.checks.has("Build") && state.checks.has("Test") &&
        state.approvals.has("Jo") && state.approvals.has("Kit");
}

export function score(state) {
    return Math.max(0, 5000 - Math.floor(state.seconds) * 5 + state.narrow * 250 +
        state.checks.size * 500 - state.broad * 250);
}

export function bestTime(seconds) {
    try {
        const previous = Number(localStorage.getItem("deke.best"));
        if (previous > 0 && previous <= seconds) return previous;
        localStorage.setItem("deke.best", String(seconds));
    } catch { /* Private browsing can disable storage. */ }
    return seconds;
}
