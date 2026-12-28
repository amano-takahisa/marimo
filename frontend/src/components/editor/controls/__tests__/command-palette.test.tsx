/* Copyright 2026 Marimo. All rights reserved. */

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cellId } from "@/__tests__/branded";
import { setupNotebook } from "@/core/cells/__tests__/harness";
import { collapseCellAtom } from "@/core/cells/actions";
import { useCellIds } from "@/core/cells/cells";
import { type CellId, HTMLCellId, SETUP_CELL_ID } from "@/core/cells/ids";
import { collapsedAtom, layoutAtom, useLayout } from "@/core/cells/layout";
import {
  cell as fixtureCell,
  CONFIG,
  document as documentFixture,
  withCells,
} from "@/core/notebook/document/__tests__/fixtures";
import { useNotebookActions } from "../../actions/useNotebookActions";
import CommandPalette from "../command-palette";
import { GO_TO_CELL_LABEL, GO_TO_CELL_PLACEHOLDER } from "../go-to-cell";
import { commandPaletteModeAtom } from "../state";

vi.mock("../../actions/useNotebookActions", () => ({
  useNotebookActions: vi.fn(),
}));
vi.mock("../../actions/useCellActionButton", () => ({
  useCellActionButtons: () => [],
}));
vi.mock("../../actions/useConfigActions", () => ({
  useConfigActions: () => [],
}));

function CellTargets() {
  const cellIds = useCellIds();
  const layout = useLayout();
  const visible = new Set(layout.columns.flatMap((column) => column.visible));
  return (
    <>
      {cellIds
        .filter((cellId) => visible.has(cellId))
        .map((cellId) => (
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

function renderPalette(store: ReturnType<typeof createStore>) {
  return render(
    <Provider store={store}>
      <button type="button" data-testid="before">
        Before
      </button>
      <CommandPalette />
      <CellTargets />
    </Provider>,
  );
}

async function openGoToCell() {
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  fireEvent.click(await screen.findByText(GO_TO_CELL_LABEL));
  return screen.findByPlaceholderText(GO_TO_CELL_PLACEHOLDER);
}

function setDocument(
  host: ReturnType<typeof setupNotebook>["host"],
  cells: Record<string, ReturnType<typeof fixtureCell>>,
  order: readonly CellId[],
) {
  const removed = Object.fromEntries(
    [cellId("c1"), cellId("c2")].map((id) => [id, null]),
  );
  host(withCells(documentFixture(), { ...removed, ...cells }, order));
}

it("builds current actions only while open and keeps the opening shortcut active", async () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const firstAction = vi.fn();
  const nextAction = vi.fn();
  vi.mocked(useNotebookActions).mockReturnValue([
    { label: "First action", handle: firstAction },
  ]);
  render(
    <Provider store={createStore()}>
      <CommandPalette />
    </Provider>,
  );
  expect(useNotebookActions).not.toHaveBeenCalled();

  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  await screen.findByPlaceholderText("Type to search...");
  fireEvent.click(screen.getByText("First action"));
  await waitFor(() => expect(firstAction).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(screen.queryByPlaceholderText("Type to search...")).toBeNull(),
  );

  vi.mocked(useNotebookActions)
    .mockClear()
    .mockReturnValue([{ label: "Updated action", handle: nextAction }]);
  fireEvent.keyDown(document, { key: "x" });
  expect(useNotebookActions).not.toHaveBeenCalled();

  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  await screen.findByPlaceholderText("Type to search...");
  expect(screen.queryByText("First action")).toBeNull();
  fireEvent.click(screen.getByText("Updated action"));
  await waitFor(() => expect(nextAction).toHaveBeenCalledOnce());
  expect(firstAction).toHaveBeenCalledOnce();
});

describe("Go to cell palette mode", () => {
  const stops: Array<() => void> = [];

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(useNotebookActions).mockReturnValue([
      { label: GO_TO_CELL_LABEL, handle: vi.fn() },
    ]);
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    for (const stop of stops.splice(0)) {
      stop();
    }
  });

  function setup() {
    return setupNotebook(stops);
  }

  it("lists all cells in document order and prioritizes exact cell-25 matches", async () => {
    const ids = Array.from({ length: 26 }, (_, index) =>
      cellId(`c${String(index).padStart(3, "0")}`),
    );
    const { store, host } = setup();
    const cells: Record<string, ReturnType<typeof fixtureCell>> = {};
    ids.forEach((id, index) => {
      const code =
        index === 24 ? "  x = 1  \nprint(x)" : `value_${index} = ${index}`;
      const name =
        index === 1
          ? "cell-25_alias"
          : index === 2
            ? "x25"
            : index === 24
              ? "kxmfpa"
              : "_";
      cells[id] = fixtureCell(id, code, { name });
    });
    cells[SETUP_CELL_ID] = fixtureCell(SETUP_CELL_ID, "import marimo as mo", {
      name: "setup",
    });
    const order = [SETUP_CELL_ID, ...ids];
    setDocument(host, cells, order);
    renderPalette(store);

    const input = await openGoToCell();
    expect(screen.queryByPlaceholderText("Type to search...")).toBeNull();

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(27);
    expect(options[0]).toHaveTextContent("cell-0");
    expect(options[0]).toHaveTextContent("setup");
    expect(options[0]).toHaveTextContent("import marimo as mo");
    expect(options.at(-1)).toHaveTextContent("cell-26");
    expect(
      options.map((option) => option.getAttribute("data-cell-id")),
    ).toEqual(order);
    expect(options.at(-1)?.getAttribute("data-cell-id")).toBe(ids[25]);

    fireEvent.change(input, { target: { value: "25" } });
    expect(
      screen
        .getAllByRole("option")
        .map((option) => option.getAttribute("data-cell-id")),
    ).toEqual([ids[24], ids[1], ids[2]]);

    fireEvent.change(input, { target: { value: "cell-25" } });
    expect(
      screen
        .getAllByRole("option")
        .map((option) => option.getAttribute("data-cell-id")),
    ).toEqual([ids[24], ids[1]]);
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("x = 1");
    expect(screen.getAllByRole("option")[0]).not.toHaveTextContent("print(x)");

    fireEvent.change(input, { target: { value: "MFP" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByText("kxmfpa")).toBeInTheDocument();
  });

  it("navigates on Enter, closes the palette, and keeps target focus", async () => {
    const c1 = cellId("c1");
    const c2 = cellId("c2");
    const { store, host } = setup();
    setDocument(
      host,
      {
        [c1]: fixtureCell(c1, "alpha = 1", { name: "alpha" }),
        [c2]: fixtureCell(c2, "beta = 2\nprint(beta)", { name: "kxmfpa" }),
      },
      [c1, c2],
    );
    renderPalette(store);
    const before = screen.getByTestId("before");
    before.focus();

    await openGoToCell();
    const input = screen.getByPlaceholderText(GO_TO_CELL_PLACEHOLDER);
    fireEvent.change(input, { target: { value: "MFP" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(screen.getByTestId(`target-${c2}`)).toHaveFocus(),
    );
    expect(screen.getByTestId(`target-${c2}`)).toHaveClass("focus-outline");
    await waitFor(() =>
      expect(screen.queryByPlaceholderText(GO_TO_CELL_PLACEHOLDER)).toBeNull(),
    );
    const { promise, resolve } = Promise.withResolvers<undefined>();
    const timer = setTimeout(() => resolve(undefined), 20);
    await act(async () => {
      await promise;
    });
    clearTimeout(timer);
    expect(screen.getByTestId(`target-${c2}`)).toHaveFocus();
    expect(before).not.toHaveFocus();
    expect(store.get(commandPaletteModeAtom)).toBe("commands");
  });

  it("supports arrows, click, no matches, and Escape", async () => {
    const c1 = cellId("c1");
    const c2 = cellId("c2");
    const { store, host } = setup();
    setDocument(
      host,
      {
        [c1]: fixtureCell(c1, "alpha = 1", { name: "alpha" }),
        [c2]: fixtureCell(c2, "beta = 2", { name: "beta" }),
      },
      [c1, c2],
    );
    renderPalette(store);

    const input = await openGoToCell();
    expect(screen.getByTestId(`go-to-cell-item-${c1}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );

    fireEvent.click(screen.getByTestId(`go-to-cell-item-${c2}`));
    await waitFor(() =>
      expect(screen.getByTestId(`target-${c2}`)).toHaveFocus(),
    );
    await waitFor(() =>
      expect(screen.queryByPlaceholderText(GO_TO_CELL_PLACEHOLDER)).toBeNull(),
    );

    const before = screen.getByTestId("before");
    before.focus();
    const nextInput = await openGoToCell();
    fireEvent.change(nextInput, { target: { value: "missing" } });
    expect(screen.getByText("No matching cells.")).toBeInTheDocument();
    fireEvent.keyDown(nextInput, { key: "Enter" });
    expect(screen.getByTestId(`target-${c1}`)).not.toHaveFocus();
    expect(screen.getByTestId(`target-${c2}`)).not.toHaveFocus();
    fireEvent.keyDown(nextInput, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByPlaceholderText(GO_TO_CELL_PLACEHOLDER)).toBeNull(),
    );
    expect(screen.getByTestId(`target-${c2}`)).not.toHaveFocus();
    expect(before).toHaveFocus();
  });

  it("unfolds a hidden target and navigates to a target in another column", async () => {
    const c1 = cellId("c1");
    const c2 = cellId("c2");
    const c3 = cellId("c3");
    const { store, host, heading } = setup();
    setDocument(
      host,
      {
        [c1]: fixtureCell(c1, "# heading", { name: "heading" }),
        [c2]: fixtureCell(c2, "beta = 2", { name: "hidden_cell" }),
        [c3]: fixtureCell(c3, "delta = 3", {
          name: "column_cell",
          config: { ...CONFIG, column: 1 },
        }),
      },
      [c1, c2, c3],
    );
    heading(c1, 1);
    act(() => {
      store.set(collapseCellAtom, { cellId: c1 });
    });
    expect(store.get(layoutAtom).columns).toHaveLength(2);
    renderPalette(store);
    expect(screen.queryByTestId(`target-${c2}`)).toBeNull();

    const input = await openGoToCell();
    fireEvent.change(input, { target: { value: "hidden" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(screen.getByTestId(`target-${c2}`)).toHaveFocus(),
    );
    expect(store.get(collapsedAtom).has(c1)).toBe(false);

    const nextInput = await openGoToCell();
    fireEvent.change(nextInput, { target: { value: "column_cell" } });
    fireEvent.keyDown(nextInput, { key: "Enter" });
    await waitFor(() =>
      expect(screen.getByTestId(`target-${c3}`)).toHaveFocus(),
    );
    expect(store.get(layoutAtom).columns[1].ids).toEqual([c3]);
  });

  it("follows stable cell ids through reorder and deletion while open", async () => {
    const c1 = cellId("c1");
    const c2 = cellId("c2");
    const c3 = cellId("c3");
    const { store, host, model } = setup();
    setDocument(
      host,
      {
        [c1]: fixtureCell(c1, "alpha = 1", { name: "alpha" }),
        [c2]: fixtureCell(c2, "beta = 2", { name: "beta" }),
        [c3]: fixtureCell(c3, "gamma = 3", { name: "gamma" }),
      },
      [c1, c2, c3],
    );
    renderPalette(store);

    const input = await openGoToCell();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    act(() => {
      store.set(model.editAtom, (tx) => tx.setOrder([c1, c3, c2]));
    });
    expect(
      screen
        .getAllByTestId(/^go-to-cell-item-/)
        .map((option) => option.getAttribute("data-cell-id")),
    ).toEqual([c1, c3, c2]);
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(screen.getByTestId(`target-${c2}`)).toHaveFocus(),
    );
    await waitFor(() =>
      expect(screen.queryByPlaceholderText(GO_TO_CELL_PLACEHOLDER)).toBeNull(),
    );

    const nextInput = await openGoToCell();
    fireEvent.change(nextInput, { target: { value: "beta" } });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    act(() => {
      store.set(model.editAtom, (tx) => tx.deleteCell(c2));
    });
    expect(screen.queryByTestId(`go-to-cell-item-${c2}`)).toBeNull();
    fireEvent.keyDown(nextInput, { key: "Enter" });
    expect(screen.getByTestId(`target-${c1}`)).not.toHaveFocus();
    expect(screen.getByTestId(`target-${c3}`)).not.toHaveFocus();
    expect(
      screen.getByPlaceholderText(GO_TO_CELL_PLACEHOLDER),
    ).toBeInTheDocument();
  });
});
