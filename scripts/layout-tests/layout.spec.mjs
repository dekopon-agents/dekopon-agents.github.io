import { expect, test } from "@playwright/test";
import site from "../../src/_data/site.json" with { type: "json" };

test("old release bookmarks reach releases, install options and limits", async ({ page }) => {
    await page.route(site.releases, route => route.fulfill({ body: "Releases" }));
    for (const [bookmark, target] of [
        ["/whats-new/", site.releases],
        ["/whats-new/#get-latest", "/deploy/"],
        ["/whats-new/#install", "/deploy/"],
        ["/whats-new/#limits", "/how-it-works/#limits"],
        ["/almanac/assets/#receipts", "/how-it-works/#limits"],
    ]) {
        await page.goto(bookmark, { waitUntil: "commit" });
        await expect(page).toHaveURL(target);
    }
});

const onCanvas = async (locator, width) => {
    const rect = await locator.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
};

for (const width of [320, 390, 499, 500, 501, 649, 650, 651, 899, 900, 901, 1440]) {
    test(`home layout at ${width}px`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 960 });
        await page.goto("/");
        const grid = page.locator(".hero-grid");
        const title = page.getByRole("heading", { level: 1 });
        const diagram = page.locator(".hero-diagram");
        const action = grid.getByRole("link", { name: "Choose an install path" });
        await expect(title).toBeVisible();
        await expect(diagram).toBeVisible();
        await expect(action).toHaveAttribute("href", "/deploy/");
        for (const locator of [grid, title, diagram, action, page.locator(".header-inner")]) {
            await onCanvas(locator, width);
        }
        const titleRect = await title.boundingBox();
        const diagramRect = await diagram.boundingBox();
        if (width <= 900) {
            expect(diagramRect.y).toBeGreaterThan(titleRect.y + titleRect.height);
            await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
        } else {
            expect(diagramRect.x).toBeGreaterThan(titleRect.x + titleRect.width);
            await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
        }
        for (const boundary of await diagram.locator("[data-hero-boundary]").all()) {
            await onCanvas(boundary, width);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        if ([320, 390, 500, 501, 650, 651, 900, 901, 1440].includes(width)) {
            await page.screenshot({ path: info.outputPath("home.png"), animations: "disabled", fullPage: true });
        }
    });
}

test("mobile menu keyboard focus and short-viewport scrolling", async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 200 });
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    const toggle = page.locator("[data-menu-toggle]");
    const nav = page.getByRole("navigation", { name: "Mobile navigation" });
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(nav).toBeVisible();
    for (const target of [toggle, page.locator(".header-github")]) {
        const box = await target.boundingBox();
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.keyboard.press("Tab");
    const firstLink = nav.getByRole("link").first();
    await expect(firstLink).toBeFocused();
    await expect(firstLink).toHaveCSS("outline-style", "solid");
    await nav.getByRole("link").last().focus();
    expect(await nav.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(nav).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveCSS("outline-style", "solid");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(firstLink).toBeFocused();
    await page.screenshot({ path: info.outputPath("mobile-menu.png"), animations: "disabled" });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/how-it-works\/$/);
});

for (const width of [320, 1440]) {
    test(`guide at ${width}px`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 960 });
        await page.goto("/how-it-works/");
        const guide = page.locator(".field-guide");
        await expect(guide).toBeVisible();
        await onCanvas(guide.getByRole("heading", { level: 1 }), width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        await page.screenshot({ path: info.outputPath("guide.png"), animations: "disabled" });
    });
}
