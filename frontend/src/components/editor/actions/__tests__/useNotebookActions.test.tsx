/* Copyright 2026 Marimo. All rights reserved. */

import { fireEvent, render, screen } from "@testing-library/react";
import { atom, createStore, Provider } from "jotai";
import type React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cellId, requestId } from "@/__tests__/branded";
import { mockDocumentModel } from "@/__mocks__/document";
import { MockExecutions } from "@/__mocks__/executions";
import { MockRequestClient } from "@/__mocks__/requests";
import { ModalProvider } from "@/components/modal/ImperativeModal";
import { TooltipProvider } from "@/components/ui/tooltip";
import { notebookAtom } from "@/core/cells/cells";
import { SETUP_CELL_ID } from "@/core/cells/ids";
import { DiscoverDataSources } from "@/core/datasets/request-registry";
import { layoutStateAtom } from "@/core/layout/state";
import { kioskModeAtom, viewStateAtom } from "@/core/mode";
import { connectionAtom } from "@/core/network/connection";
import { requestClientAtom } from "@/core/network/requests";
import { DocumentProvider } from "@/core/notebook/document";
import {
  cell,
  document as documentOf,
  withCells,
} from "@/core/notebook/document/__tests__/fixtures";
import { filenameAtom } from "@/core/saving/file-state";
import { activeNotebookReplicaAtom } from "@/core/session/active-notebook";
import { ConnectionState } from "@/core/session/types";
import {
  DEFAULT_EXPORT_OPTIONS,
  exportOptionsAtom,
  lastExportFormatAtom,
} from "../../actions/export-dialog/state";
import { NotebookMenuDropdown } from "../../controls/notebook-menu-dropdown";
import {
  commandPaletteAtom,
  commandPaletteModeAtom,
} from "../../controls/state";

const c1 = cellId("c1");
const c2 = cellId("c2");
const c3 = cellId("c3");

function fixtureDocument() {
  return withCells(
    documentOf(),
    {
      [SETUP_CELL_ID]: cell(SETUP_CELL_ID, "import marimo as mo", {
        name: "setup",
      }),
      c1: cell("c1", "x = 1", { name: "_" }),
      c2: cell("c2", "y = 2", { name: "manual" }),
      c3: cell("c3", "z = 3", { name: "__" }),
    },
    [SETUP_CELL_ID, c1, c2, c3],
  );
}

function setup() {
  const store = createStore();
  const { model, documentAtom, stop } = mockDocumentModel(store, null);
  store.set(documentAtom, fixtureDocument());
  MockExecutions.seed(store, []);
  const replica = store.get(activeNotebookReplicaAtom);
  if (replica === null) {
    throw new Error("expected a replica");
  }
  store.set(activeNotebookReplicaAtom, {
    ...replica,
    notebookAtom: atom({
      ...MockExecutions.notebook(),
      operations: ["notebook.edit"],
    }),
  });
  return { store, model, stop };
}

const stops: Array<() => void> = [];

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Assign names to unnamed cells", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("PointerEvent", MouseEvent);
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.spyOn(DiscoverDataSources, "request").mockResolvedValue({
      request_id: requestId("request-id"),
      sources: [],
    });
  });

  it("is available from the notebook menu and renames unnamed cells only", () => {
    const { store, model, stop } = setup();
    stops.push(stop);
    store.set(requestClientAtom, MockRequestClient.create());
    store.set(filenameAtom, "/project/notebook.py");
    store.set(viewStateAtom, { mode: "edit", cellAnchor: null });
    store.set(connectionAtom, { state: ConnectionState.OPEN });
    store.set(kioskModeAtom, false);
    store.set(layoutStateAtom, {
      selectedLayout: "vertical",
      layoutData: {},
    });
    store.set(exportOptionsAtom, DEFAULT_EXPORT_OPTIONS);
    store.set(lastExportFormatAtom, "html");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <DocumentProvider model={model}>
          <TooltipProvider>
            <ModalProvider>{children}</ModalProvider>
          </TooltipProvider>
        </DocumentProvider>
      </Provider>
    );
    render(<NotebookMenuDropdown />, { wrapper });

    fireEvent.pointerDown(screen.getByTestId("notebook-menu-dropdown"), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(
      screen.getByTestId(
        "notebook-menu-dropdown-Assign names to unnamed cells",
      ),
    );

    const doc = () => store.get(model.documentAtom);
    expect(doc()?.cells.get(c1)?.name).toMatch(/^[a-z]{6}$/);
    expect(doc()?.cells.get(c3)?.name).toMatch(/^[a-z]{6}$/);
    expect(doc()?.cells.get(c1)?.name).not.toBe(doc()?.cells.get(c3)?.name);
    expect(doc()?.cells.get(SETUP_CELL_ID)?.name).toBe("setup");
    expect(doc()?.cells.get(c2)?.name).toBe("manual");
    expect(store.get(notebookAtom).history).toHaveLength(1);

    fireEvent.pointerDown(screen.getByTestId("notebook-menu-dropdown"), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(
      screen.getByTestId("notebook-menu-dropdown-Undo cell naming"),
    );
    expect(doc()?.cells.get(c1)?.name).toBe("_");
    expect(doc()?.cells.get(c3)?.name).toBe("__");
    expect(doc()?.cells.get(SETUP_CELL_ID)?.name).toBe("setup");
    expect(store.get(notebookAtom).history).toEqual([]);
  });

  it("opens the Go to cell search from the notebook menu", () => {
    const { store, model, stop } = setup();
    stops.push(stop);
    store.set(requestClientAtom, MockRequestClient.create());
    store.set(filenameAtom, "/project/notebook.py");
    store.set(viewStateAtom, { mode: "edit", cellAnchor: null });
    store.set(connectionAtom, { state: ConnectionState.OPEN });
    store.set(kioskModeAtom, false);
    store.set(layoutStateAtom, {
      selectedLayout: "vertical",
      layoutData: {},
    });
    store.set(exportOptionsAtom, DEFAULT_EXPORT_OPTIONS);
    store.set(lastExportFormatAtom, "html");
    store.set(commandPaletteAtom, false);
    store.set(commandPaletteModeAtom, "commands");

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <DocumentProvider model={model}>
          <TooltipProvider>
            <ModalProvider>{children}</ModalProvider>
          </TooltipProvider>
        </DocumentProvider>
      </Provider>
    );
    render(<NotebookMenuDropdown />, { wrapper });

    fireEvent.pointerDown(screen.getByTestId("notebook-menu-dropdown"), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(screen.getByTestId("notebook-menu-dropdown-Go to cell"));
    expect(store.get(commandPaletteAtom)).toBe(true);
    expect(store.get(commandPaletteModeAtom)).toBe("go-to-cell");
  });
});
