/* Copyright 2026 Marimo. All rights reserved. */

import type React from "react";
import { useState } from "react";
import { toast } from "@/components/ui/use-toast";
import { useCellData, useCellIndex } from "@/core/cells/cells";
import type { CellId } from "@/core/cells/ids";
import { isInternalCellName } from "@/core/cells/names";
import { useNotebookDocumentEdit } from "@/core/notebook/document";
import { cn } from "@/utils/cn";
import { NameCellInput } from "../actions/name-cell-input";

const UNNAMED_LABEL = "Unnamed";

async function writeClipboardText(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const CellSideLabel = ({
  cellId,
  editable = true,
}: {
  cellId: CellId;
  editable?: boolean;
}) => {
  const { name } = useCellData(cellId);
  const cellIndex = useCellIndex(cellId);
  const edit = useNotebookDocumentEdit();
  const [editing, setEditing] = useState(false);

  if (cellIndex === undefined) {
    return null;
  }

  const isUnnamed = isInternalCellName(name);
  const displayName = isUnnamed ? UNNAMED_LABEL : name;

  const handleCopy = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (isUnnamed) {
      return;
    }
    if (await writeClipboardText(name)) {
      toast({ description: "Cell name copied to clipboard" });
    } else {
      toast({
        title: "Copy failed",
        description: "Failed to copy cell name to clipboard.",
        variant: "danger",
      });
    }
  };

  return (
    <div
      className="absolute right-full top-0 z-10 mr-[30px] flex w-20 flex-col items-end gap-0.5 pt-1 print:hidden"
      data-testid="cell-side-label"
    >
      <button
        type="button"
        disabled={isUnnamed}
        onClick={handleCopy}
        onKeyDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        className={cn(
          "max-w-full truncate rounded-sm font-mono text-xs leading-4 text-muted-foreground select-none",
          !isUnnamed &&
            "cursor-pointer hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
        )}
        title={isUnnamed ? "Unnamed cells cannot be copied" : "Copy cell name"}
        aria-label={`cell-${cellIndex}`}
      >
        cell-{cellIndex}
      </button>
      {editing ? (
        <NameCellInput
          value={name}
          onChange={(newName) => edit((tx) => tx.setName(cellId, newName))}
          onEnterKey={() => setEditing(false)}
          onEscapeKey={() => setEditing(false)}
          onBlur={() => setEditing(false)}
          placeholder="cell name"
          autoFocus={true}
          aria-label={`Cell name for cell-${cellIndex}`}
          className="mb-0 h-5 px-1 py-0 text-right text-xs"
        />
      ) : editable ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setEditing(true);
          }}
          onKeyDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          className={cn(
            "block max-w-full truncate rounded-sm text-right text-xs leading-4 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
            isUnnamed
              ? "italic text-muted-foreground"
              : "text-foreground hover:text-foreground/80",
          )}
          title={isUnnamed ? "Unnamed; click to rename" : name}
          aria-label={displayName}
        >
          {displayName}
        </button>
      ) : (
        <span
          className="block max-w-full truncate text-right text-xs leading-4 text-foreground"
          title={name}
          aria-label={displayName}
        >
          {displayName}
        </span>
      )}
    </div>
  );
};
