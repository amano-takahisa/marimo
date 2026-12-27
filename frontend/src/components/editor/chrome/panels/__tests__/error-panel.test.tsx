/* Copyright 2026 Marimo. All rights reserved. */

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cellId } from "@/__tests__/branded";
import { MockNotebook } from "@/__mocks__/notebook";
import { MockRequestClient } from "@/__mocks__/requests";
import { notebookAtom, useNotebook } from "@/core/cells/cells";
import { type CellId, HTMLCellId, SETUP_CELL_ID } from "@/core/cells/ids";
import { requestClientAtom } from "@/core/network/requests";
import ErrorsPanel from "../error-panel";

const unnamedId = cellId("u001");
const namedId = cellId("n001");

function CellTargets() {
  const { cellIds } = useNotebook();
  return (
    <>
      {cellIds.map((cellId) => (
        <div
          key={cellId}
          id={HTMLCellId.create(cellId)}
          tabIndex={-1}
          data-testid={`target-${cellId}`}
        />
      ))}
    </>
  );
}

function seedErrors(
  store: ReturnType<typeof createStore>,
  cells: Array<{ cellId: CellId; name: string }>,
) {
  return MockNotebook.withErrors(
    store,
    cells.map(({ cellId, name }) => ({
      cellId,
      cellName: name,
      code: "raise ValueError('bad')",
      error: {
        kind: "exception",
        name: "ValueError",
        message: "bad",
      },
    })),
  );
}

function setNotebook(
  store: ReturnType<typeof createStore>,
  cells: Array<{ cellId: CellId; name: string }>,
) {
  act(() => {
    store.set(notebookAtom, (state) => ({
      ...state,
      cellIds: cells.map((cell) => cell.cellId),
      cellData: Object.fromEntries(
        cells.map(({ cellId, name }) => [
          cellId,
          {
            ...state.cellData[cellId],
            name,
          },
        ]),
      ),
    }));
  });
}

function renderPanel(store: ReturnType<typeof createStore>) {
  store.set(requestClientAtom, MockRequestClient.create());
  return render(
    <Provider store={store}>
      <ErrorsPanel />
      <CellTargets />
    </Provider>,
  );
}

describe("ErrorsPanel cell labels", () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("shows setup, unnamed, and named labels and follows live move and rename", async () => {
    const store = createStore();
    seedErrors(store, [
      { cellId: SETUP_CELL_ID, name: "setup" },
      { cellId: unnamedId, name: "_" },
      { cellId: namedId, name: "kxmfpa" },
    ]);
    renderPanel(store);

    expect(
      screen.getByRole("link", { name: "cell-0 (setup)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "cell-1" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "cell-2 (kxmfpa)" }),
    ).toBeInTheDocument();

    setNotebook(store, [
      { cellId: SETUP_CELL_ID, name: "setup" },
      { cellId: namedId, name: "renamed" },
      { cellId: unnamedId, name: "_" },
    ]);
    expect(
      screen.getByRole("link", { name: "cell-1 (renamed)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "cell-2" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "cell-2 (kxmfpa)" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "cell-1 (renamed)" }));
    await waitFor(() =>
      expect(screen.getByTestId(`target-${namedId}`)).toHaveFocus(),
    );
  });

  it("removes a deleted error and renumbers the remaining link without jumping to the replacement", async () => {
    const store = createStore();
    seedErrors(store, [
      { cellId: SETUP_CELL_ID, name: "setup" },
      { cellId: namedId, name: "kxmfpa" },
      { cellId: unnamedId, name: "_" },
    ]);
    renderPanel(store);

    expect(
      screen.getByRole("link", { name: "cell-1 (kxmfpa)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "cell-2" })).toBeInTheDocument();

    setNotebook(store, [
      { cellId: SETUP_CELL_ID, name: "setup" },
      { cellId: unnamedId, name: "_" },
    ]);
    expect(
      screen.queryByRole("link", { name: "cell-1 (kxmfpa)" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId(`target-${namedId}`)).not.toBeInTheDocument();
    const replacement = screen.getByRole("link", { name: "cell-1" });
    expect(replacement).toBeInTheDocument();

    fireEvent.click(replacement);
    await waitFor(() =>
      expect(screen.getByTestId(`target-${unnamedId}`)).toHaveFocus(),
    );
  });
});
