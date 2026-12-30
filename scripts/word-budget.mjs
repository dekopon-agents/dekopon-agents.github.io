export function warnWordBudget(message, overBy) {
    const prefix = process.env.GITHUB_ACTIONS === "true" ? "::warning::" : "Warning: ";
    console.warn(`${prefix}${message} (over by ${overBy})`);
}
