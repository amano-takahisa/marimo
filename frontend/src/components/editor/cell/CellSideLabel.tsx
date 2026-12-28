/* Copyright 2026 Marimo. All rights reserved. */

import type React from "react";
import { toast } from "@/components/ui/use-toast";
import { useCellData, useCellIndex } from "@/core/cells/cells";
import type { CellId } from "@/core/cells/ids";
import { isInternalCellName } from "@/core/cells/names";
import { cn } from "@/utils/cn";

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

export const CellSideLabel = ({ cellId }: { cellId: CellId }) => {
  const { name } = useCellData(cellId);
  const cellIndex = useCellIndex(cellId);

  if (cellIndex === undefined) {
    return null;
  }

  const isUnnamed = isInternalCellName(name);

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
      className="absolute right-full top-0 z-10 mr-[30px] flex w-20 justify-end border-b-0! pt-1 print:hidden"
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
    </div>
  );
};
