/* Copyright 2026 Marimo. All rights reserved. */

import { SearchIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNotebook } from "@/core/cells/cells";
import type { CellId } from "@/core/cells/ids";
import { isInternalCellName } from "@/core/cells/names";
import type { CellData } from "@/core/cells/types";
import { cn } from "@/utils/cn";

export const GO_TO_CELL_LABEL = "Go to cell";
export const GO_TO_CELL_PLACEHOLDER = "Search cells by number or name...";

export interface CellSearchEntry {
  cellId: CellId;
  index: number;
  name: string;
  code: string;
}

/** The first line of code, trimmed, as shown beside a cell in search results. */
export function firstCodeLine(code: string): string {
  return code.split(/\r?\n/, 1)[0]?.trim() ?? "";
}

export function getCellSearchResults(
  cellIds: readonly CellId[],
  cellData: Readonly<Record<CellId, CellData | undefined>>,
  query: string,
): CellSearchEntry[] {
  const entries = cellIds.map((cellId, index) => ({
    cellId,
    index,
    name: cellData[cellId]?.name ?? "",
    code: cellData[cellId]?.code ?? "",
  }));
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) {
    return entries;
  }

  const numberQuery = /^\d+$/.test(normalizedQuery);
  const positionQuery = /^cell-\d*$/.test(normalizedQuery);

  return entries
    .map((entry) => {
      const position = `cell-${entry.index}`;
      const name = isInternalCellName(entry.name)
        ? ""
        : entry.name.toLowerCase();
      const exactPosition =
        normalizedQuery === position || normalizedQuery === String(entry.index);
      const partialPosition =
        (numberQuery && String(entry.index).includes(normalizedQuery)) ||
        (positionQuery && position.includes(normalizedQuery));
      const exactName = name !== "" && normalizedQuery === name;
      const partialName = name !== "" && name.includes(normalizedQuery);
      if (!exactPosition && !partialPosition && !exactName && !partialName) {
        return null;
      }
      const rank = exactPosition ? 0 : exactName ? 1 : partialPosition ? 2 : 3;
      return { entry, rank };
    })
    .filter((result): result is { entry: CellSearchEntry; rank: number } =>
      Boolean(result),
    )
    .toSorted(
      (a, b) =>
        a.rank - b.rank ||
        a.entry.index - b.entry.index ||
        a.entry.cellId.localeCompare(b.entry.cellId),
    )
    .map(({ entry }) => entry);
}

const optionId = (cellId: CellId) => `go-to-cell-option-${cellId}`;

function displayName(name: string): string {
  return isInternalCellName(name) ? "Unnamed" : name;
}

/* oxlint-disable jsx-a11y/prefer-tag-over-role -- Combobox listbox pattern. */
export function GoToCellSearch({
  onSelectCell,
  onEscape,
}: {
  onSelectCell: (cellId: CellId) => void;
  onEscape: () => void;
}) {
  const { cellIds, cellData } = useNotebook();
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => getCellSearchResults(cellIds, cellData, query),
    [cellIds, cellData, query],
  );
  const [selectedCellId, setSelectedCellId] = useState<CellId | null>(
    () => cellIds[0] ?? null,
  );

  const activeCellId =
    selectedCellId !== null &&
    results.some((result) => result.cellId === selectedCellId)
      ? selectedCellId
      : null;

  const selectCell = (cellId: CellId) => {
    setSelectedCellId(cellId);
  };

  const moveSelection = (offset: -1 | 1) => {
    if (results.length === 0) {
      return;
    }
    const currentIndex = activeCellId
      ? results.findIndex((result) => result.cellId === activeCellId)
      : -1;
    const nextIndex =
      currentIndex === -1
        ? offset === 1
          ? 0
          : results.length - 1
        : (currentIndex + offset + results.length) % results.length;
    selectCell(results[nextIndex].cellId);
  };

  useEffect(() => {
    if (!activeCellId) {
      return;
    }
    document
      .getElementById(optionId(activeCellId))
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeCellId]);

  return (
    <>
      <div
        className="flex items-center border-b px-3"
        // oxlint-disable-next-line react/no-unknown-property
        cmdk-input-wrapper=""
      >
        <SearchIcon className="mr-2 h-4 w-4 shrink-0 opacity-50" />
        <input
          autoFocus={true}
          aria-label="Search cells"
          aria-autocomplete="list"
          aria-controls="go-to-cell-results"
          aria-activedescendant={
            activeCellId ? optionId(activeCellId) : undefined
          }
          aria-expanded={true}
          role="combobox"
          data-testid="go-to-cell-search"
          value={query}
          onChange={(event) => {
            const nextQuery = event.target.value;
            setQuery(nextQuery);
            setSelectedCellId(
              getCellSearchResults(cellIds, cellData, nextQuery)[0]?.cellId ??
                null,
            );
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              event.stopPropagation();
              moveSelection(1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              event.stopPropagation();
              moveSelection(-1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              event.stopPropagation();
              if (activeCellId) {
                onSelectCell(activeCellId);
              }
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              onEscape();
            }
          }}
          placeholder={GO_TO_CELL_PLACEHOLDER}
          className="placeholder:text-foreground-muted flex h-11 w-full rounded-md bg-transparent py-3 text-sm outline-hidden"
        />
      </div>
      <div
        id="go-to-cell-results"
        role="listbox"
        aria-label="Cells"
        className="max-h-[300px] overflow-y-auto overflow-x-hidden p-1"
      >
        {results.length === 0 ? (
          <div className="py-6 text-center text-sm">No matching cells.</div>
        ) : (
          <>
            <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
              Cells
            </div>
            {results.map((entry) => {
              const active = entry.cellId === activeCellId;
              const name = displayName(entry.name);
              const line = firstCodeLine(entry.code);
              return (
                <div
                  key={entry.cellId}
                  id={optionId(entry.cellId)}
                  role="option"
                  aria-selected={active}
                  tabIndex={-1}
                  data-cell-id={entry.cellId}
                  data-testid={`go-to-cell-item-${entry.cellId}`}
                  onMouseEnter={() => selectCell(entry.cellId)}
                  onClick={() => onSelectCell(entry.cellId)}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-sm px-2 py-2 text-sm outline-hidden",
                    active
                      ? "bg-accent text-accent-foreground"
                      : "text-foreground hover:bg-accent/50",
                  )}
                >
                  <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">
                    {`cell-${entry.index}`}
                  </span>
                  <span
                    className={cn(
                      "w-28 shrink-0 truncate",
                      isInternalCellName(entry.name) &&
                        "italic text-muted-foreground",
                    )}
                    title={isInternalCellName(entry.name) ? undefined : name}
                  >
                    {name}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground",
                      !line && "italic",
                    )}
                    title={line}
                  >
                    {line || "Empty cell"}
                  </span>
                </div>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}
/* oxlint-enable jsx-a11y/prefer-tag-over-role */
