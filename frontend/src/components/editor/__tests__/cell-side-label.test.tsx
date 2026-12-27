/* Copyright 2026 Marimo. All rights reserved. */

import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentWrapper } from "@/__mocks__/document";
import { MockExecutions } from "@/__mocks__/executions";
import { MockRequestClient } from "@/__mocks__/requests";
import { cellId } from "@/__tests__/branded";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/use-toast";
import { notebookAtom } from "@/core/cells/cells";
import { SETUP_CELL_ID } from "@/core/cells/ids";
import { setupNotebook } from "@/core/cells/__tests__/harness";
import { defaultUserConfig } from "@/core/config/config-schema";
import type { AppMode } from "@/core/mode";
import { requestClientAtom } from "@/core/network/requests";
import {
  cell,
  document as documentOf,
  withCells,
} from "@/core/notebook/document/__tests__/fixtures";
import { Cell } from "../notebook-cell";

vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));

const c1 = cellId("c1");
const c2 = cellId("c2");
const c3 = cellId("c3");
const longName = "a_very_long_manual_cell_name_that_overflows";
const stops: Array<() => void> = [];
const clipboardDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard",
);

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  vi.restoreAllMocks();
});

function setup(mode: AppMode = "edit") {
  const notebook = setupNotebook(stops);
  notebook.host(
    withCells(
      documentOf(),
      {
        [SETUP_CELL_ID]: cell(SETUP_CELL_ID, "import marimo as mo", {
          name: "setup",
        }),
        c1: cell("c1", "x = 1", { name: "kxmfpa" }),
        c2: cell("c2", "y = 2", { name: longName }),
        c3: cell("c3", "z = 3", { name: "_" }),
      },
      [SETUP_CELL_ID, c1, c2, c3],
    ),
  );
  const { store, model } = notebook;
  store.set(requestClientAtom, MockRequestClient.create());
  MockExecutions.seed(store, []);
  const userConfig = defaultUserConfig();
  const rendered = render(
    <DocumentWrapper store={store} model={model}>
      <TooltipProvider>
        {[SETUP_CELL_ID, c1, c2, c3].map((id) => (
          <Cell
            key={id}
            cellId={id}
            theme="light"
            mode={mode}
            userConfig={userConfig}
            showPlaceholder={false}
            canDelete={true}
            canMoveX={true}
            isCollapsed={false}
            collapseCount={0}
          />
        ))}
      </TooltipProvider>
    </DocumentWrapper>,
  );
  stops.unshift(rendered.unmount);
  const cellElement = (id: string) => {
    const element = rendered.container.querySelector<HTMLElement>(
      `[data-cell-id="${id}"]`,
    );
    if (!element) {
      throw new Error(`Expected cell ${id}`);
    }
    return element;
  };
  return { ...notebook, container: rendered.container, cellElement };
}

function setClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
}

describe("CellSideLabel", () => {
  it("shows stacked positions and names for setup and regular cells", () => {
    const { cellElement } = setup();

    const setupCell = cellElement(SETUP_CELL_ID);
    expect(within(setupCell).getByTestId("cell-side-label")).toBeTruthy();
    expect(
      within(setupCell).getByRole("button", { name: "cell-0" }),
    ).toBeTruthy();
    expect(within(setupCell).getByText("setup").tagName).toBe("SPAN");

    const firstCell = cellElement(c1);
    const label = within(firstCell).getByTestId("cell-side-label");
    expect(label.classList.contains("print:hidden")).toBe(true);
    const number = within(firstCell).getByRole("button", { name: "cell-1" });
    const name = within(firstCell).getByRole("button", { name: "kxmfpa" });
    expect(number.tagName).toBe("BUTTON");
    expect(name.tagName).toBe("BUTTON");
    expect(
      number.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const longCell = cellElement(c2);
    const longNameButton = within(longCell).getByRole("button", {
      name: longName,
    });
    expect(longNameButton.classList.contains("truncate")).toBe(true);
    expect(longNameButton).toHaveAttribute("title", longName);

    const unnamedCell = cellElement(c3);
    expect(
      within(unnamedCell).getByRole("button", { name: "cell-3" }),
    ).toBeDisabled();
    expect(
      within(unnamedCell).getByRole("button", { name: "Unnamed" }),
    ).toBeEnabled();
  });

  it("copies only the name from the number button and reports success or failure", async () => {
    const writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    setClipboard(writeText);
    const { cellElement } = setup();

    const number = within(cellElement(c1)).getByRole("button", {
      name: "cell-1",
    });
    number.focus();
    expect(number).toHaveFocus();
    await act(async () => {
      fireEvent.click(number);
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledExactlyOnceWith("kxmfpa");
    expect(toast).toHaveBeenCalledWith({
      description: "Cell name copied to clipboard",
    });

    vi.mocked(toast).mockClear();
    const unnamed = within(cellElement(c3)).getByRole("button", {
      name: "cell-3",
    });
    expect(unnamed).toBeDisabled();
    fireEvent.click(unnamed);
    expect(writeText).toHaveBeenCalledOnce();

    writeText.mockRejectedValueOnce(new Error("denied"));
    await act(async () => {
      fireEvent.click(number);
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Copy failed",
        description: "Failed to copy cell name to clipboard.",
        variant: "danger",
      }),
    );
  });

  it("edits names inline with Enter, empty commit, Escape, and menu sync", async () => {
    const { cellElement, store, model } = setup();
    const firstCell = cellElement(c1);

    fireEvent.click(within(firstCell).getByRole("button", { name: "kxmfpa" }));
    const emptyInput = within(firstCell).getByRole("textbox");
    expect(emptyInput).toHaveValue("kxmfpa");
    fireEvent.change(emptyInput, { target: { value: "" } });
    fireEvent.blur(emptyInput);
    expect(within(firstCell).queryByRole("textbox")).toBeNull();
    expect(store.get(model.documentAtom)?.cells.get(c1)?.name).toBe("kxmfpa");

    fireEvent.click(within(firstCell).getByRole("button", { name: "kxmfpa" }));
    const input = within(firstCell).getByRole("textbox");
    fireEvent.change(input, { target: { value: "renamed" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(
        within(firstCell).getByRole("button", { name: "renamed" }),
      ).toBeTruthy(),
    );
    expect(store.get(model.documentAtom)?.cells.get(c1)?.name).toBe("renamed");
    expect(store.get(notebookAtom).cellData[c1]?.name).toBe("renamed");

    act(() => {
      store.set(model.editAtom, (tx) => tx.setName(c1, "menu_name"));
    });
    expect(
      within(firstCell).getByRole("button", { name: "menu_name" }),
    ).toBeTruthy();

    fireEvent.click(
      within(firstCell).getByRole("button", { name: "menu_name" }),
    );
    const cancelledInput = within(firstCell).getByRole("textbox");
    fireEvent.change(cancelledInput, { target: { value: "discarded" } });
    fireEvent.keyDown(cancelledInput, { key: "Escape" });
    fireEvent.blur(cancelledInput);
    expect(within(firstCell).queryByRole("textbox")).toBeNull();
    expect(store.get(model.documentAtom)?.cells.get(c1)?.name).toBe(
      "menu_name",
    );

    const unnamedCell = cellElement(c3);
    fireEvent.click(
      within(unnamedCell).getByRole("button", { name: "Unnamed" }),
    );
    const unnamedInput = within(unnamedCell).getByRole("textbox");
    expect(unnamedInput).toHaveValue("");
    fireEvent.change(unnamedInput, { target: { value: "freshname" } });
    fireEvent.keyDown(unnamedInput, { key: "Enter" });
    await waitFor(() =>
      expect(store.get(model.documentAtom)?.cells.get(c3)?.name).toBe(
        "freshname",
      ),
    );
    expect(
      within(unnamedCell).getByRole("button", { name: "freshname" }),
    ).toBeEnabled();
  });

  it("keeps setup immutable", () => {
    const { cellElement, store, model } = setup();
    const setupCell = cellElement(SETUP_CELL_ID);
    const setupName = within(setupCell).getByText("setup");
    expect(setupName.tagName).toBe("SPAN");
    fireEvent.click(setupName);
    expect(within(setupCell).queryByRole("textbox")).toBeNull();
    expect(store.get(model.documentAtom)?.cells.get(SETUP_CELL_ID)?.name).toBe(
      "setup",
    );
  });

  it("hides labels while presenting and print", () => {
    const edit = setup("edit");
    expect(
      edit.container.querySelectorAll('[data-testid="cell-side-label"]'),
    ).toHaveLength(4);
    const label = within(edit.cellElement(c1)).getByTestId("cell-side-label");
    expect(label.classList.contains("print:hidden")).toBe(true);

    const present = setup("present");
    expect(
      present.container.querySelectorAll('[data-testid="cell-side-label"]'),
    ).toHaveLength(0);
  });
});
