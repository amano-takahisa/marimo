/* Copyright 2026 Marimo. All rights reserved. */

import { spawn, type ChildProcess } from "node:child_process";
import { copyFile, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { openCellActions, pressShortcut } from "./helper";
import { waitForMarimoApp } from "./test-utils";

let baseUrl: string;

function delay(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Could not allocate a port for the edit server");
  }
  server.close();
  return address.port;
}

async function waitForServer(url: string): Promise<void> {
  for (let attempt = 0; attempt < 150; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // The server is still starting.
    }
    await delay(200);
  }
  throw new Error(`Edit server did not become ready at ${url}`);
}

let editServer: ChildProcess | null = null;

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const uvArgs = ["run"];
  if (process.env.UV_NO_SYNC === "1" || process.env.UV_NO_SYNC === "true") {
    uvArgs.push("--no-sync");
  }
  uvArgs.push("marimo", "-q", "edit", "-p", String(port), "--headless", "--no-token");
  editServer = spawn("uv", uvArgs, {
    cwd: process.cwd(),
    env: process.env,
    detached: true,
    stdio: "ignore",
  });
  await waitForServer(baseUrl);
});

test.afterAll(async () => {
  const pid = editServer?.pid;
  if (pid === undefined) {
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    // The server already exited.
  }
  await delay(500);
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // The server and its kernel already exited.
  }
});

function notebookUrl(filePath: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("file", path.relative(process.cwd(), filePath));
  return url.toString();
}

function cellByNumber(page: Page, index: number): Locator {
  return page
    .locator(".marimo-cell")
    .filter({
      has: page.locator(
        `[data-testid="cell-side-label"] button[aria-label="cell-${index}"]`,
      ),
    });
}

async function errorLinkByName(
  page: Page,
  name: string,
): Promise<Locator> {
  const link = page.getByRole("link", { name, exact: true });
  if (!(await link.isVisible())) {
    await page.getByTestId("footer-panel").click();
  }
  await expect(link).toBeVisible();
  return link;
}

async function saveNotebook(page: Page): Promise<void> {
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      /\/notebooks\/[^/]+\/save$/.test(new URL(response.url()).pathname),
  );
  await page.getByTestId("save-button").click();
  expect((await saved).ok()).toBe(true);
  await expect(page.locator("#save-button")).toHaveClass(/hint-green/);
}

test("cell-25 search and error link, rename, move, save, reload, and generated Python", async ({
  page,
  context,
}, testInfo) => {
  const fixture = "cell_navigation.py";
  const notebookPath = testInfo.outputPath(fixture);
  await copyFile(path.join("e2e-tests", "py", fixture), notebookPath);
  const url = notebookUrl(notebookPath);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(url).origin,
  });
  await page.goto(url);
  await waitForMarimoApp(page);
  await pressShortcut(page, "global.runStale");
  await expect(page.locator(".marimo-cell.has-error")).toHaveCount(1, {
    timeout: 30_000,
  });
  await expect(page.locator(".marimo-cell")).toHaveCount(26);

  const setupCell = page.locator('[data-cell-name="setup"]');
  await expect(setupCell).toHaveCount(1);
  await expect(setupCell.getByTestId("cell-side-label")).toContainText(
    "cell-0",
  );
  await expect(setupCell.getByTestId("cell-side-label")).toContainText("setup");

  const errorCell = cellByNumber(page, 25);
  await expect(errorCell).toHaveCount(1);
  const cellId = await errorCell.getAttribute("data-cell-id");
  expect(cellId).toBeTruthy();
  const stableCell = page.locator(`[data-cell-id="${cellId}"]`);
  await expect(stableCell.getByTestId("cell-side-label")).toContainText(
    "cell-25",
  );
  await expect(stableCell.getByTestId("cell-side-label")).toContainText(
    "kxmfpa",
  );

  // Search path: exact cell-25 priority and first code line.
  await pressShortcut(page, "global.commandPalette");
  await expect(page.getByPlaceholder("Type to search...")).toBeVisible();
  await page.getByText("Go to cell", { exact: true }).click();
  const search = page.getByPlaceholder("Search cells by number or name...");
  await expect(search).toBeVisible();
  await expect(search).toBeFocused();
  await search.fill("25");
  const firstResult = page.locator('[data-testid^="go-to-cell-item-"]').first();
  await expect(firstResult).toContainText("cell-25");
  await expect(firstResult).toContainText("kxmfpa");
  await expect(firstResult).toContainText("1 / 0");
  await page.keyboard.press("Enter");
  await expect(search).toBeHidden();
  await expect(stableCell).toBeFocused();
  await expect(stableCell).toHaveClass(/error-outline/);

  // Error panel path: combined label and navigation to the same cell.
  const errorLink = await errorLinkByName(page, "cell-25 (kxmfpa)");
  await errorLink.click();
  await expect(stableCell).toBeFocused();
  await expect(stableCell).toHaveClass(/error-outline/);

  // Copy only the name from the number button.
  await stableCell
    .getByRole("button", { name: "cell-25", exact: true })
    .click();
  await expect(
    page.getByText("Cell name copied to clipboard", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "kxmfpa",
  );

  // Inline rename updates the error label and keeps the same cell ID.
  await stableCell
    .getByRole("button", { name: "kxmfpa", exact: true })
    .click();
  const nameInput = stableCell.getByTestId("cell-name-input");
  await expect(nameInput).toBeVisible();
  await nameInput.fill("renamed_cell");
  await nameInput.press("Enter");
  await expect(
    stableCell.getByRole("button", { name: "renamed_cell", exact: true }),
  ).toBeVisible();
  const renamedLink = await errorLinkByName(page, "cell-25 (renamed_cell)");
  await renamedLink.click();
  await expect(stableCell).toBeFocused();

  // Move the cell up: the error label follows its new position and ID.
  await openCellActions(page, stableCell);
  await page.getByRole("option", { name: /^Move cell up/ }).click();
  await expect(stableCell.getByTestId("cell-side-label")).toContainText(
    "cell-24",
  );
  const movedLink = await errorLinkByName(page, "cell-24 (renamed_cell)");
  await movedLink.click();
  await expect(stableCell).toBeFocused();

  // Save and inspect the generated Python.
  await saveNotebook(page);
  await expect
    .poll(async () => readFile(notebookPath, "utf8"))
    .toContain("def renamed_cell(");
  const saved = await readFile(notebookPath, "utf8");
  expect(saved).toContain("def renamed_cell(");
  expect(saved).not.toContain("def kxmfpa(");
  expect(saved).toContain("with app.setup:");
  expect(saved).toContain("import marimo as mo");
  expect(saved).toContain("1 / 0");
  expect(saved.indexOf("def renamed_cell")).toBeLessThan(
    saved.indexOf("def c023"),
  );

  // Reopen the generated Python from a fresh path and verify both jump paths.
  const reloadedPath = testInfo.outputPath("reloaded_cell_navigation.py");
  await copyFile(notebookPath, reloadedPath);
  await page.goto(notebookUrl(reloadedPath));
  await waitForMarimoApp(page);
  await pressShortcut(page, "global.runStale");
  await expect(page.locator(".marimo-cell.has-error")).toHaveCount(1, {
    timeout: 30_000,
  });
  await expect(page.locator(".marimo-cell")).toHaveCount(26);
  const reloadedCell = cellByNumber(page, 24);
  await expect(reloadedCell).toHaveCount(1);
  await expect(
    reloadedCell.getByTestId("cell-side-label"),
  ).toContainText("renamed_cell");

  const reloadedLink = await errorLinkByName(page, "cell-24 (renamed_cell)");
  await reloadedLink.click();
  await expect(reloadedCell).toBeFocused();
  await expect(reloadedCell).toHaveClass(/error-outline/);

  await pressShortcut(page, "global.commandPalette");
  await page.getByText("Go to cell", { exact: true }).click();
  const reloadedSearch = page.getByPlaceholder(
    "Search cells by number or name...",
  );
  await reloadedSearch.fill("24");
  await expect(
    page.locator('[data-testid^="go-to-cell-item-"]').first(),
  ).toContainText("cell-24");
  await expect(
    page.locator('[data-testid^="go-to-cell-item-"]').first(),
  ).toContainText("renamed_cell");
  await page.keyboard.press("Escape");
});

test("existing unnamed notebook bulk rename diff and single undo", async ({
  page,
}, testInfo) => {
  const fixture = "cell_navigation_unnamed.py";
  const notebookPath = testInfo.outputPath(fixture);
  await copyFile(path.join("e2e-tests", "py", fixture), notebookPath);
  const original = await readFile(notebookPath, "utf8");
  await page.goto(notebookUrl(notebookPath));
  await waitForMarimoApp(page);
  await expect(page.locator(".marimo-cell")).toHaveCount(4);

  await expect(
    page.getByRole("button", { name: "Unnamed", exact: true }),
  ).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "manual_name", exact: true }),
  ).toHaveCount(1);
  expect(await readFile(notebookPath, "utf8")).toBe(original);

  // Save untouched to capture the codegen baseline (saving must not name cells).
  await saveNotebook(page);
  const baseline = await readFile(notebookPath, "utf8");
  expect(baseline).toMatch(/^def _\(\):/m);
  expect(baseline).not.toMatch(/^def [a-z]{6}\(\):/m);
  expect(baseline).toContain("def manual_name():");
  expect(baseline).toContain("with app.setup:");

  await page.getByTestId("notebook-menu-dropdown").click();
  await page
    .getByTestId("notebook-menu-dropdown-Assign names to unnamed cells")
    .click();
  await expect(
    page.getByRole("button", { name: "Unnamed", exact: true }),
  ).toHaveCount(0);

  const secondCell = cellByNumber(page, 2);
  const thirdCell = cellByNumber(page, 3);
  const secondName = (
    await secondCell
      .locator('[data-testid="cell-side-label"] button')
      .nth(1)
      .textContent()
  )?.trim();
  const thirdName = (
    await thirdCell
      .locator('[data-testid="cell-side-label"] button')
      .nth(1)
      .textContent()
  )?.trim();
  expect(secondName).toMatch(/^[a-z]{6}$/);
  expect(thirdName).toMatch(/^[a-z]{6}$/);
  expect(secondName).not.toBe(thirdName);

  await saveNotebook(page);
  await expect
    .poll(async () => readFile(notebookPath, "utf8"))
    .toContain(`def ${secondName}(`);
  const afterBulk = await readFile(notebookPath, "utf8");
  expect(afterBulk).toContain(`def ${secondName}(`);
  expect(afterBulk).toContain(`def ${thirdName}(`);
  expect(afterBulk).toContain("def manual_name():");
  expect(afterBulk).toContain("with app.setup:");

  const baselineLines = baseline.split("\n");
  const afterBulkLines = afterBulk.split("\n");
  expect(afterBulkLines.length).toBe(baselineLines.length);
  const changedLines = afterBulkLines.flatMap((line, index) =>
    line === baselineLines[index] ? [] : [[baselineLines[index], line]],
  );
  expect(changedLines).toHaveLength(2);
  for (const [before, after] of changedLines) {
    expect(before).toBe("def _():");
    expect(after).toMatch(/^def [a-z]{6}\(\):$/);
  }

  // A single undo restores both unnamed cells and the generated file.
  await page.getByTestId("notebook-menu-dropdown").click();
  await page.getByTestId("notebook-menu-dropdown-Undo cell naming").click();
  await expect(
    page.getByRole("button", { name: "Unnamed", exact: true }),
  ).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "manual_name", exact: true }),
  ).toHaveCount(1);
  await saveNotebook(page);
  const afterUndo = await readFile(notebookPath, "utf8");
  expect(afterUndo).toBe(baseline);

  await page.getByTestId("notebook-menu-dropdown").click();
  await expect(
    page.getByTestId("notebook-menu-dropdown-Undo cell naming"),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
});
