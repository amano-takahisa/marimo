/* Copyright 2026 Marimo. All rights reserved. */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { cellId } from "@/__tests__/branded";
import { exportedForTesting, notebookAtom } from "@/core/cells/cells";
import type { CellId } from "@/core/cells/ids";
import { createCell } from "@/core/cells/types";
import {
  firstCodeLine,
  GO_TO_CELL_PLACEHOLDER,
  getCellSearchResults,
  GoToCellSearch,
} from "../go-to-cell";

interface TestCell {
  id: CellId;
  name: string;
  code: string;
}

function createNotebookStore(cells: TestCell[]) {
  const store = createStore();
  setCells(store, cells);
  return store;
}

function setCells(store: ReturnType<typeof createStore>, cells: TestCell[]) {
  const base = exportedForTesting.initialNotebookState();
  store.set(notebookAtom, {
    ...base,
    cellIds: cells.map((cell) => cell.id),
    cellData: Object.fromEntries(
      cells.map((cell) => [
        cell.id,
        createCell({
          id: cell.id,
          name: cell.name,
          code: cell.code,
        }),
      ]),
    ),
  });
}

const [c1, c2, c3] = ["c1", "c2", "c3"].map(cellId);

describe("cell search matching", () => {
  const ids = Array.from({ length: 26 }, (_, index) =>
    cellId(`c${String(index).padStart(4, "0")}`),
  );
  const data = Object.fromEntries(
    ids.map((id, index) => [
      id,
      createCell({
        id,
        name:
          index === 2
            ? "cell-25_alias"
            : index === 3
              ? "x25"
              : index === 25
                ? "kxmfpa"
                : "_",
        code: index === 25 ? "  x = 1  \nprint(x)" : "",
      }),
    ]),
  );

  it("returns document order for an empty query and keeps exact positions first", () => {
    expect(getCellSearchResults(ids, data, " ").map((r) => r.index)).toEqual(
      ids.map((_, index) => index),
    );
    expect(getCellSearchResults(ids, data, "25").map((r) => r.index)).toEqual([
      25, 2, 3,
    ]);
    expect(
      getCellSearchResults(ids, data, "cell-25").map((r) => r.index),
    ).toEqual([25, 2]);
  });

  it("matches names partially, case-insensitively, and ignores unnamed markers", () => {
    expect(getCellSearchResults(ids, data, "MFP").map((r) => r.index)).toEqual([
      25,
    ]);
    expect(getCellSearchResults(ids, data, "_").map((r) => r.index)).toEqual([
      2,
    ]);
    expect(firstCodeLine(data[ids[25]]?.code ?? "")).toBe("x = 1");
  });
});

describe("GoToCellSearch", () => {
  it("shows number, name, and first code line in document order", () => {
    const store = createNotebookStore([
      { id: c1, name: "_", code: "  x = 1  \nprint(x)" },
      { id: c2, name: "kxmfpa", code: "y = 2\nz = 3" },
      { id: c3, name: "manual", code: "" },
    ]);
    render(
      <Provider store={store}>
        <GoToCellSearch onSelectCell={vi.fn()} onEscape={vi.fn()} />
      </Provider>,
    );
    expect(screen.getByPlaceholderText(GO_TO_CELL_PLACEHOLDER)).toHaveFocus();
    const options = screen.getAllByRole("option");
    expect(
      options.map((option) => option.getAttribute("data-cell-id")),
    ).toEqual([c1, c2, c3]);
    expect(options[0]).toHaveTextContent("cell-0");
    expect(options[0]).toHaveTextContent("Unnamed");
    expect(options[0]).toHaveTextContent("x = 1");
    expect(options[0]).not.toHaveTextContent("print(x)");
    expect(options[1]).toHaveTextContent("cell-1");
    expect(options[1]).toHaveTextContent("kxmfpa");
    expect(options[1]).toHaveTextContent("y = 2");
    expect(options[2]).toHaveTextContent("cell-2");
    expect(options[2]).toHaveTextContent("manual");
    expect(options[2]).toHaveTextContent("Empty cell");
  });

  it("supports arrows, Enter, click, Escape, and no matches", () => {
    const store = createNotebookStore([
      { id: c1, name: "_", code: "x = 1" },
      { id: c2, name: "kxmfpa", code: "y = 2" },
      { id: c3, name: "manual", code: "" },
    ]);
    const onSelectCell = vi.fn();
    const onEscape = vi.fn();
    render(
      <Provider store={store}>
        <GoToCellSearch onSelectCell={onSelectCell} onEscape={onEscape} />
      </Provider>,
    );
    const input = screen.getByTestId("go-to-cell-search");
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
    expect(screen.getByTestId(`go-to-cell-item-${c3}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).toHaveBeenCalledExactlyOnceWith(c3);

    onSelectCell.mockClear();
    fireEvent.click(screen.getByTestId(`go-to-cell-item-${c2}`));
    expect(onSelectCell).toHaveBeenCalledExactlyOnceWith(c2);

    onSelectCell.mockClear();
    fireEvent.change(input, { target: { value: "MFP" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveTextContent(
      "kxmfpa",
    );

    fireEvent.change(input, { target: { value: "missing" } });
    expect(screen.getByText("No matching cells.")).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onEscape).toHaveBeenCalledOnce();
  });

  it("does not retarget an implicit selection when its cell is deleted", () => {
    const store = createNotebookStore([
      { id: c1, name: "alpha", code: "x = 1" },
      { id: c2, name: "beta", code: "y = 2" },
      { id: c3, name: "gamma", code: "z = 3" },
    ]);
    const onSelectCell = vi.fn();
    render(
      <Provider store={store}>
        <GoToCellSearch onSelectCell={onSelectCell} onEscape={vi.fn()} />
      </Provider>,
    );
    const input = screen.getByTestId("go-to-cell-search");
    fireEvent.change(input, { target: { value: "cell-1" } });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );

    act(() =>
      setCells(store, [
        { id: c1, name: "alpha", code: "x = 1" },
        { id: c3, name: "gamma", code: "z = 3" },
      ]),
    );
    expect(screen.getByTestId(`go-to-cell-item-${c3}`)).toHaveAttribute(
      "aria-selected",
      "false",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByTestId(`go-to-cell-item-${c3}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).toHaveBeenCalledExactlyOnceWith(c3);
  });

  it("does not retarget when the implicitly selected partial match is renamed out", () => {
    const store = createNotebookStore([
      { id: c1, name: "match_alpha", code: "x = 1" },
      { id: c2, name: "match_beta", code: "y = 2" },
      { id: c3, name: "other", code: "z = 3" },
    ]);
    const onSelectCell = vi.fn();
    render(
      <Provider store={store}>
        <GoToCellSearch onSelectCell={onSelectCell} onEscape={vi.fn()} />
      </Provider>,
    );
    const input = screen.getByTestId("go-to-cell-search");
    fireEvent.change(input, { target: { value: "match" } });
    expect(screen.getByTestId(`go-to-cell-item-${c1}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );

    act(() =>
      setCells(store, [
        { id: c1, name: "renamed", code: "x = 1" },
        { id: c2, name: "match_beta", code: "y = 2" },
        { id: c3, name: "other", code: "z = 3" },
      ]),
    );
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "false",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "match_beta" } });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).toHaveBeenCalledExactlyOnceWith(c2);
  });

  it("pins the initial empty-query selection to its cell id across reorder", () => {
    const store = createNotebookStore([
      { id: c1, name: "alpha", code: "x = 1" },
      { id: c2, name: "beta", code: "y = 2" },
      { id: c3, name: "gamma", code: "z = 3" },
    ]);
    const onSelectCell = vi.fn();
    render(
      <Provider store={store}>
        <GoToCellSearch onSelectCell={onSelectCell} onEscape={vi.fn()} />
      </Provider>,
    );
    const input = screen.getByTestId("go-to-cell-search");
    expect(screen.getByTestId(`go-to-cell-item-${c1}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );

    act(() =>
      setCells(store, [
        { id: c2, name: "beta", code: "y = 2" },
        { id: c1, name: "alpha", code: "x = 1" },
        { id: c3, name: "gamma", code: "z = 3" },
      ]),
    );
    expect(
      screen
        .getAllByRole("option")
        .map((option) => option.getAttribute("data-cell-id")),
    ).toEqual([c2, c1, c3]);
    expect(screen.getByTestId(`go-to-cell-item-${c1}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).toHaveBeenCalledExactlyOnceWith(c1);
  });

  it("keeps selection on the same cell id across reorder, rename, and deletion", () => {
    const store = createNotebookStore([
      { id: c1, name: "alpha", code: "x = 1" },
      { id: c2, name: "beta", code: "y = 2" },
      { id: c3, name: "gamma", code: "z = 3" },
    ]);
    const onSelectCell = vi.fn();
    render(
      <Provider store={store}>
        <GoToCellSearch onSelectCell={onSelectCell} onEscape={vi.fn()} />
      </Provider>,
    );
    const input = screen.getByTestId("go-to-cell-search");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );

    act(() =>
      setCells(store, [
        { id: c1, name: "alpha", code: "x = 1" },
        { id: c3, name: "gamma", code: "z = 3" },
        { id: c2, name: "beta", code: "y = 2" },
      ]),
    );
    expect(
      screen
        .getAllByRole("option")
        .map((option) => option.getAttribute("data-cell-id")),
    ).toEqual([c1, c3, c2]);
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).toHaveBeenCalledExactlyOnceWith(c2);

    onSelectCell.mockClear();
    fireEvent.change(input, { target: { value: "beta" } });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    act(() =>
      setCells(store, [
        { id: c3, name: "gamma", code: "z = 3" },
        { id: c2, name: "renamed", code: "y = 2" },
        { id: c1, name: "alpha", code: "x = 1" },
      ]),
    );
    expect(screen.getByText("No matching cells.")).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "renamed" } });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).toHaveBeenCalledExactlyOnceWith(c2);

    onSelectCell.mockClear();
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByTestId(`go-to-cell-item-${c2}`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    act(() =>
      setCells(store, [
        { id: c3, name: "gamma", code: "z = 3" },
        { id: c1, name: "alpha", code: "x = 1" },
      ]),
    );
    expect(screen.queryByTestId(`go-to-cell-item-${c2}`)).toBeNull();
    expect(
      screen
        .getAllByRole("option")
        .some((option) => option.getAttribute("aria-selected") === "true"),
    ).toBe(false);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCell).not.toHaveBeenCalled();
  });
});
