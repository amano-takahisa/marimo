/* Copyright 2026 Marimo. All rights reserved. */

import { useAtom, useSetAtom } from "jotai";
import { CommandIcon } from "lucide-react";
import React from "react";
import { renderShortcut } from "@/components/shortcuts/renderShortcut";
import { Tooltip } from "@/components/ui/tooltip";
import { Button } from "../inputs/Inputs";
import { commandPaletteAtom, commandPaletteModeAtom } from "./state";

export const CommandPaletteButton: React.FC = () => {
  const [open, setCommandPaletteOpen] = useAtom(commandPaletteAtom);
  const setMode = useSetAtom(commandPaletteModeAtom);
  const toggle = () => {
    if (!open) {
      setMode("commands");
    }
    setCommandPaletteOpen(!open);
  };

  return (
    <Tooltip content={renderShortcut("global.commandPalette")}>
      <Button
        data-testid="command-palette-button"
        onClick={toggle}
        shape="rectangle"
        color="hint-green"
      >
        <CommandIcon strokeWidth={1.5} size={18} />
      </Button>
    </Tooltip>
  );
};
