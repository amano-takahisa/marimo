/* Copyright 2026 Marimo. All rights reserved. */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cellId } from "@/__tests__/branded";
import { HTMLCellId, SCRATCH_CELL_ID } from "@/core/cells/ids";
import { goToCellLine } from "@/core/codemirror/go-to-definition/utils";
import { CellLink, CellLinkError, CellLinkTraceback } from "../cell-link";

const showCellIfHidden = vi.hoisted(() => vi.fn());
const linkState = vi.hoisted(() => ({
  name: "Target" as string | undefined,
  index: 0 as number | undefined,
}));
const targetId = cellId("target");

vi.mock("@/core/cells/actions", () => ({
  useCellActions: () => ({ showCellIfHidden }),
}));
vi.mock("@/core/cells/cells", () => ({
  useCellNames: () => ({ [targetId]: linkState.name }),
  useCellIndex: () => linkState.index,
}));
vi.mock("@/core/saving/filename", () => ({ useFilename: () => "notebook.py" }));
vi.mock("@/core/codemirror/go-to-definition/utils", () => ({
  goToCellLine: vi.fn(),
}));

function flushNavigation() {
  act(() => vi.advanceTimersToNextFrame());
}

describe("CellLink navigation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    showCellIfHidden.mockReset();
    linkState.name = "Target";
    linkState.index = 0;
  });
  afterEach(() => vi.useRealTimers());

  it("focuses, scrolls, and highlights the target on keyboard activation", () => {
    render(
      <>
        <CellLink cellId={targetId} />
        <div
          id={HTMLCellId.create(targetId)}
          tabIndex={-1}
          data-testid="target"
        />
      </>,
    );
    const target = screen.getByTestId("target");
    target.scrollIntoView = vi.fn();
    const focus = vi.spyOn(target, "focus");
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", `#${target.id}`);
    expect(link).toHaveTextContent("cell-0 (Target)");
    link.focus();
    // Native anchors emit a click with detail=0 when activated with Enter.
    expect(fireEvent.click(link, { detail: 0 })).toBe(false);
    flushNavigation();

    expect(showCellIfHidden).toHaveBeenCalledExactlyOnceWith({
      cellId: targetId,
    });
    expect(target).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(target.scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      behavior: "smooth",
      block: "center",
    });
    expect(target).toHaveClass("focus-outline");
  });

  it("uses the shared position-and-name label and follows movement and rename", () => {
    const { rerender } = render(<CellLink cellId={targetId} />);
    expect(screen.getByRole("link")).toHaveTextContent("cell-0 (Target)");

    linkState.name = "_";
    linkState.index = 25;
    rerender(<CellLink cellId={targetId} />);
    expect(screen.getByRole("link")).toHaveTextContent("cell-25");
    expect(screen.getByRole("link")).not.toHaveTextContent("Unnamed");

    linkState.name = "setup";
    linkState.index = 0;
    rerender(<CellLink cellId={targetId} />);
    expect(screen.getByRole("link")).toHaveTextContent("cell-0 (setup)");

    linkState.name = "kxmfpa";
    linkState.index = 25;
    rerender(<CellLink cellId={targetId} />);
    expect(screen.getByRole("link")).toHaveTextContent("cell-25 (kxmfpa)");

    linkState.name = "renamed";
    rerender(<CellLink cellId={targetId} />);
    expect(screen.getByRole("link")).toHaveTextContent("cell-25 (renamed)");
  });

  it("preserves custom formatCellName labels", () => {
    linkState.name = "_";
    linkState.index = 25;
    render(
      <CellLink
        cellId={targetId}
        formatCellName={(name) => `custom:${name}`}
      />,
    );
    expect(screen.getByRole("link")).toHaveTextContent("custom:cell-25");
  });

  it("does not navigate to a replacement when the target cell id is gone", () => {
    linkState.name = undefined;
    linkState.index = undefined;
    const replacementId = cellId("replacement");
    render(
      <>
        <CellLinkError cellId={targetId} />
        <div
          id={HTMLCellId.create(replacementId)}
          tabIndex={-1}
          data-testid="replacement"
        />
      </>,
    );
    fireEvent.click(screen.getByRole("link"));
    flushNavigation();
    expect(showCellIfHidden).toHaveBeenCalledExactlyOnceWith({
      cellId: targetId,
    });
    expect(screen.getByTestId("replacement")).not.toHaveFocus();
  });

  it("reveals a hidden destination before moving focus", () => {
    function HiddenCell() {
      const [visible, setVisible] = useState(false);
      showCellIfHidden.mockImplementation(() => setVisible(true));
      return (
        <>
          <CellLink cellId={targetId} skipScroll={true} />
          {visible && (
            <div
              id={HTMLCellId.create(targetId)}
              tabIndex={-1}
              data-testid="target"
            />
          )}
        </>
      );
    }
    render(<HiddenCell />);
    expect(screen.queryByTestId("target")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link"));
    flushNavigation();
    expect(screen.getByTestId("target")).toHaveFocus();
  });

  it.each([
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
  ])("preserves browser activation for %o", (modifiers) => {
    render(<CellLink cellId={targetId} />);
    const link = screen.getByRole("link");
    link.focus();
    expect(fireEvent.click(link, modifiers)).toBe(true);
    flushNavigation();
    expect(showCellIfHidden).not.toHaveBeenCalled();
    expect(link).toHaveFocus();
  });

  it("lets traceback line navigation choose the final focus", () => {
    render(
      <>
        <CellLinkTraceback cellId={targetId} lineNumber={7} />
        <div
          id={HTMLCellId.create(targetId)}
          tabIndex={-1}
          data-testid="target"
        >
          <textarea aria-label="Editor" />
        </div>
      </>,
    );
    const target = screen.getByTestId("target");
    target.scrollIntoView = vi.fn();
    const editor = screen.getByRole("textbox", { name: "Editor" });
    expect(screen.getByRole("link")).toHaveTextContent(
      "marimo://notebook.py#cell=Target",
    );
    vi.mocked(goToCellLine).mockImplementation(() => {
      expect(target).toHaveFocus();
      editor.focus();
      return true;
    });
    fireEvent.click(screen.getByRole("link"));
    flushNavigation();
    expect(goToCellLine).toHaveBeenCalledExactlyOnceWith(targetId, 7);
    expect(editor).toHaveFocus();
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it("keeps scratch references non-navigable", () => {
    render(
      <CellLink cellId={SCRATCH_CELL_ID} formatCellName={() => "scratch"} />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("scratch"));
    flushNavigation();
    expect(showCellIfHidden).not.toHaveBeenCalled();
  });
});
