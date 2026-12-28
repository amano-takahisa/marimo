/* Copyright 2026 Marimo. All rights reserved. */

import { act, renderHook } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { cellId } from "@/__tests__/branded";
import type { JotaiStore } from "@/core/state/jotai";
import { cell, CONFIG } from "@/core/notebook/document/__tests__/fixtures";
import {
  addSetupCellAtom,
  collapseCellAtom,
  createCellAtom,
  deleteCellsAtom,
} from "../actions";
import { dropCellOverCellAtom, moveCellAtom } from "../arrange";
import { cellIdToIndexMapAtom, notebookAtom, useCellIndex } from "../cells";
import { type CellId, SETUP_CELL_ID } from "../ids";
import { layoutAtom } from "../layout";
import { setupNotebook } from "./harness";

vi.mock("../scrollCellIntoView", () => ({
  focusAndScrollCellIntoView: vi.fn(),
}));

const c1 = cellId("c1");
const c2 = cellId("c2");
const stops: Array<() => void> = [];

afterEach(() => {
  for (const stop of stops.splice(0)) {
    stop();
  }
});

const positions = (store: JotaiStore) => [...store.get(cellIdToIndexMapAtom)];

describe("cell positions in document order", () => {
  it("counts setup as cell 0 only when it is present", () => {
    const { store, order } = setupNotebook(stops);
    expect(order()).toEqual([c1, c2]);
    expect(positions(store)).toEqual([
      [c1, 0],
      [c2, 1],
    ]);
    expect(
      store.get(cellIdToIndexMapAtom).get(cellId("missing")),
    ).toBeUndefined();

    store.set(addSetupCellAtom, { code: "import marimo as mo" });
    expect(order()).toEqual([SETUP_CELL_ID, c1, c2]);
    expect(positions(store)).toEqual([
      [SETUP_CELL_ID, 0],
      [c1, 1],
      [c2, 2],
    ]);

    store.set(deleteCellsAtom, { cellIds: [SETUP_CELL_ID] });
    expect(order()).toEqual([c1, c2]);
    expect(positions(store)).toEqual([
      [c1, 0],
      [c2, 1],
    ]);
  });

  it("renumbers around inserted and deleted cells", () => {
    const { store, order } = setupNotebook(stops);
    const inserted = store.set(createCellAtom, {
      before: c2,
      code: "z = 3",
      focus: false,
    });
    if (!inserted) {
      throw new Error("expected a created cell");
    }
    expect(order()).toEqual([c1, inserted, c2]);
    expect(positions(store)).toEqual([
      [c1, 0],
      [inserted, 1],
      [c2, 2],
    ]);

    store.set(deleteCellsAtom, { cellIds: [inserted] });
    expect(order()).toEqual([c1, c2]);
    expect(positions(store)).toEqual([
      [c1, 0],
      [c2, 1],
    ]);
    expect(store.get(cellIdToIndexMapAtom).get(inserted)).toBeUndefined();
  });

  it("follows cells moved within and between columns", () => {
    const c3 = cellId("c3");
    const c4 = cellId("c4");
    const { store, order, columns } = setupNotebook(stops, {
      c3: cell("c3", "z = 3", { config: { ...CONFIG, column: 1 } }),
      c4: cell("c4", "w = 4"),
    });
    expect(columns()).toEqual([
      [c1, c2],
      [c3, c4],
    ]);
    expect(positions(store)).toEqual([
      [c1, 0],
      [c2, 1],
      [c3, 2],
      [c4, 3],
    ]);

    store.set(moveCellAtom, { cellId: c2, direction: "right" });
    expect(order()).toEqual([c1, c2, c3, c4]);
    store.set(moveCellAtom, { cellId: c2, direction: "left" });
    expect(order()).toEqual([c2, c1, c3, c4]);
    expect(positions(store)).toEqual([
      [c2, 0],
      [c1, 1],
      [c3, 2],
      [c4, 3],
    ]);

    store.set(dropCellOverCellAtom, {
      cellId: c1,
      overCellId: c4,
    });
    expect(columns()).toEqual([[c2], [c3, c1, c4]]);
    expect(order()).toEqual([c2, c3, c1, c4]);
    expect(positions(store)).toEqual([
      [c2, 0],
      [c3, 1],
      [c1, 2],
      [c4, 3],
    ]);
  });

  it("keeps gaps for cells hidden by a fold", () => {
    const c3 = cellId("c3");
    const c4 = cellId("c4");
    const { store, order, visible, heading } = setupNotebook(stops, {
      c3: cell("c3", "z = 3"),
      c4: cell("c4", "w = 4"),
    });
    heading(c1, 1);
    heading(c4, 1);
    store.set(collapseCellAtom, { cellId: c1 });
    expect(visible()).toEqual([c1, c4]);
    expect(order()).toEqual([c1, c2, c3, c4]);
    expect(positions(store)).toEqual([
      [c1, 0],
      [c2, 1],
      [c3, 2],
      [c4, 3],
    ]);
  });
});

describe("cell position subscriptions", () => {
  const c3 = cellId("c3");

  function renderPositions(store: JotaiStore) {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
    const renders = { first: vi.fn(), second: vi.fn() };
    const first = renderHook(
      () => {
        renders.first();
        return useCellIndex(c1);
      },
      { wrapper },
    );
    const second = renderHook(
      () => {
        renders.second();
        return useCellIndex(c2);
      },
      { wrapper },
    );
    return { first, second, renders };
  }

  it("shares one map calculation and re-renders only cells whose position changed", () => {
    const { store, order } = setupNotebook(stops);
    const read = vi.spyOn(cellIdToIndexMapAtom, "read");
    onTestFinished(() => read.mockRestore());
    const { first, second, renders } = renderPositions(store);
    expect(first.result.current).toBe(0);
    expect(second.result.current).toBe(1);
    renders.first.mockClear();
    renders.second.mockClear();
    read.mockClear();

    let inserted: CellId | null = null;
    act(() => {
      inserted = store.set(createCellAtom, {
        before: c2,
        code: "z = 3",
        focus: false,
      });
    });
    if (!inserted) {
      throw new Error("expected a created cell");
    }
    expect(order()).toEqual([c1, inserted, c2]);
    expect(read).toHaveBeenCalledOnce();
    expect(first.result.current).toBe(0);
    expect(second.result.current).toBe(2);
    expect(renders.first).not.toHaveBeenCalled();
    expect(renders.second).toHaveBeenCalledTimes(1);

    act(() => {
      store.set(createCellAtom, {
        after: c2,
        code: "w = 4",
        focus: false,
      });
    });
    expect(read).toHaveBeenCalledTimes(2);
    expect(renders.first).not.toHaveBeenCalled();
    expect(renders.second).toHaveBeenCalledTimes(1);

    act(() => {
      store.set(deleteCellsAtom, { cellIds: [c1] });
    });
    expect(first.result.current).toBeUndefined();
    expect(second.result.current).toBe(1);
    expect(renders.first).toHaveBeenCalledTimes(1);
    expect(renders.second).toHaveBeenCalledTimes(2);
  });

  it("returns undefined for cells outside the document", () => {
    const { store } = setupNotebook(stops);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
    const unknown = renderHook(() => useCellIndex(c3), { wrapper });
    expect(unknown.result.current).toBeUndefined();
    act(() => {
      store.set(createCellAtom, {
        after: c2,
        id: c3,
        code: "z = 3",
        focus: false,
      });
    });
    expect(unknown.result.current).toBe(2);
  });

  it("releases its subscription on unmount", () => {
    const { store } = setupNotebook(stops);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
    const read = vi.spyOn(cellIdToIndexMapAtom, "read");
    onTestFinished(() => read.mockRestore());
    const { result, unmount } = renderHook(() => useCellIndex(c2), {
      wrapper,
    });
    expect(result.current).toBe(1);
    const layout = store.get(layoutAtom);
    read.mockClear();
    unmount();

    act(() => {
      store.set(moveCellAtom, { cellId: c2, before: true });
    });
    expect(read).not.toHaveBeenCalled();
    expect(store.get(layoutAtom).columns[0].ids).toEqual([c2, c1]);
    expect(layout.columns[0].ids).toEqual([c1, c2]);
  });

  it("keeps the shared map cached across many cells and code edits", () => {
    const ids = Array.from({ length: 500 }, (_, index) =>
      cellId(`pos-${index}`),
    );
    const { store, model, order } = setupNotebook(
      stops,
      Object.fromEntries(
        ids.map((id, index) => [id, cell(id, `x = ${index}`, { name: "_" })]),
      ),
    );
    expect(order()).toEqual([c1, c2, ...ids]);

    const read = vi.spyOn(cellIdToIndexMapAtom, "read");
    onTestFinished(() => read.mockRestore());
    const before = store.get(cellIdToIndexMapAtom);
    expect(read).toHaveBeenCalledOnce();
    expect(before.size).toBe(ids.length + 2);
    expect(before.get(ids[499])).toBe(501);
    read.mockClear();

    store.set(model.editAtom, (tx) => tx.setCode(ids[0], "changed"));
    for (let index = 1; index < 5; index++) {
      store.set(model.editAtom, (tx) => tx.setCode(ids[index], `y = ${index}`));
    }
    expect(store.get(notebookAtom).cellData[ids[0]].code).toBe("changed");
    expect(store.get(cellIdToIndexMapAtom)).toBe(before);
    expect(read).not.toHaveBeenCalled();

    store.set(moveCellAtom, { cellId: ids[0], before: false });
    const after = store.get(cellIdToIndexMapAtom);
    expect(read).toHaveBeenCalledOnce();
    expect(store.get(cellIdToIndexMapAtom)).toBe(after);
    expect(read).toHaveBeenCalledOnce();
    expect(after).not.toBe(before);
    expect(after.size).toBe(ids.length + 2);
    expect(after.get(ids[1])).toBe(2);
    expect(after.get(ids[0])).toBe(3);
    expect(after.get(ids[2])).toBe(4);
    expect(after.get(ids[499])).toBe(501);
  });
});
