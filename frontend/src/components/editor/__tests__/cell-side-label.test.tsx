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
  it("shows only the position beside setup and ordinary cells", () => {
    const { cellElement } = setup();
    for (const [index, id] of [SETUP_CELL_ID, c1, c2, c3].entries()) {
      const label = within(cellElement(id)).getByTestId("cell-side-label");
      expect(label.textContent).toBe(`cell-${index}`);
    }
    expect(
      within(cellElement(c3)).getByRole("button", { name: "cell-3" }),
    ).toBeDisabled();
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
