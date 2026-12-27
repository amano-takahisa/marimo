/* Copyright 2026 Marimo. All rights reserved. */

import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useRef } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { lastFocusedCellAtom } from "@/core/cells/focus";
import type { CellId } from "@/core/cells/ids";
import { hotkeysAtom } from "@/core/config/config";
import { type HotkeyAction, isHotkeyAction } from "@/core/hotkeys/hotkeys";
import { parseShortcut } from "@/core/hotkeys/shortcuts";
import { useEventListener } from "@/hooks/useEventListener";
import { Objects } from "@/utils/objects";
import { useRegisteredActions } from "../../../core/hotkeys/actions";
import { useRecentCommands } from "../../../hooks/useRecentCommands";
import { KeyboardHotkeys } from "../../shortcuts/renderShortcut";
import {
  type ActionButton,
  flattenActions,
  isParentAction,
} from "../actions/types";
import { useCellActionButtons } from "../actions/useCellActionButton";
import { useConfigActions } from "../actions/useConfigActions";
import { useNotebookActions } from "../actions/useNotebookActions";
import { useNavigateToCell } from "../links/cell-link";
import { GO_TO_CELL_LABEL, GoToCellSearch } from "./go-to-cell";
import {
  commandPaletteAtom,
  type CommandPaletteMode,
  commandPaletteModeAtom,
} from "./state";

const CommandPalette = () => {
  const [open, setOpen] = useAtom(commandPaletteAtom);
  const [mode, setMode] = useAtom(commandPaletteModeAtom);
  const skipCloseFocusRestoreRef = useRef(false);
  const hotkeys = useAtomValue(hotkeysAtom);

  useEffect(() => {
    if (open) {
      skipCloseFocusRestoreRef.current = false;
    }
  }, [open]);

  useEventListener(document, "keydown", (e) => {
    if (parseShortcut(hotkeys.getHotkey("global.commandPalette").key)(e)) {
      e.preventDefault();
      if (!open) {
        setMode("commands");
        skipCloseFocusRestoreRef.current = false;
      }
      setOpen(!open);
    }
  });

  const closeForNavigation = () => {
    skipCloseFocusRestoreRef.current = true;
    setOpen(false);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      onCloseAutoFocus={
        skipCloseFocusRestoreRef.current
          ? (event) => event.preventDefault()
          : undefined
      }
    >
      <CommandPaletteContent
        mode={mode}
        setMode={setMode}
        onNavigateAway={closeForNavigation}
      />
    </CommandDialog>
  );
};

// The dialog mounts these subscriptions only while its content is present.
const CommandPaletteContent = ({
  mode,
  setMode,
  onNavigateAway,
}: {
  mode: CommandPaletteMode;
  setMode: (mode: CommandPaletteMode) => void;
  onNavigateAway: () => void;
}) => {
  const setOpen = useSetAtom(commandPaletteAtom);
  const navigateToCell = useNavigateToCell();
  useEffect(
    () => () => {
      setMode("commands");
    },
    [setMode],
  );
  const registeredActions = useRegisteredActions();
  const lastFocusedCell = useAtomValue(lastFocusedCellAtom);
  const hotkeys = useAtomValue(hotkeysAtom);
  // Cell actions
  let cellActions = useCellActionButtons({ cell: lastFocusedCell }).flat();
  cellActions = flattenActions(cellActions);
  // Notebook actions
  const configActions = useConfigActions();
  let notebookActions = useNotebookActions();
  notebookActions = [
    ...flattenActions(notebookActions),
    ...flattenActions(configActions),
  ];

  const notebookActionsWithoutHotkeys = notebookActions.filter(
    (action) => !action.hotkey,
  );
  const keyedNotebookActions: Record<string, ActionButton | undefined> =
    Objects.keyBy(notebookActionsWithoutHotkeys, (action) => action.label);

  const { recentCommands, addRecentCommand } = useRecentCommands();
  const recentCommandsSet = new Set(recentCommands);

  const renderShortcutCommandItem = (
    shortcut: HotkeyAction,
    props: {
      disabled?: boolean;
      tooltip?: React.ReactNode;
    },
  ) => {
    const action = registeredActions[shortcut];
    if (!action) {
      return null;
    }
    const hotkey = hotkeys.getHotkey(shortcut);

    return (
      <CommandItem
        disabled={props.disabled}
        keywords={hotkey.additionalKeywords}
        onSelect={() => {
          addRecentCommand(shortcut);
          // Close first and then run the action, so the dialog doesn't steal focus
          setOpen(false);
          requestAnimationFrame(() => {
            action();
          });
        }}
        key={shortcut}
        value={hotkey.name}
      >
        <span>
          {hotkey.name}
          {props.tooltip && <span className="ml-2">{props.tooltip}</span>}
        </span>
        <CommandShortcut>
          <KeyboardHotkeys shortcut={hotkey.key} />
        </CommandShortcut>
      </CommandItem>
    );
  };

  const renderCommandItem = ({
    label,
    handle,
    props = {},
    hotkey,
    additionalKeywords,
    keepOpen = false,
  }: {
    label: string;
    handle: () => void;
    props?: { disabled?: boolean; tooltip?: React.ReactNode };
    hotkey?: HotkeyAction;
    additionalKeywords?: string[];
    keepOpen?: boolean;
  }) => {
    return (
      <CommandItem
        disabled={props.disabled}
        keywords={additionalKeywords}
        onSelect={() => {
          if (keepOpen) {
            handle();
            return;
          }
          addRecentCommand(label);
          setOpen(false);
          requestAnimationFrame(() => {
            handle();
          });
        }}
        key={label}
        value={label}
      >
        <span>
          {label}
          {props.tooltip && <span className="ml-2">({props.tooltip})</span>}
        </span>
        {hotkey && (
          <CommandShortcut>
            <KeyboardHotkeys shortcut={hotkeys.getHotkey(hotkey).key} />
          </CommandShortcut>
        )}
      </CommandItem>
    );
  };

  if (mode === "go-to-cell") {
    return (
      <GoToCellSearch
        onSelectCell={(cellId: CellId) => {
          onNavigateAway();
          navigateToCell(cellId);
        }}
        onEscape={() => setOpen(false)}
      />
    );
  }

  return (
    <>
      <CommandInput placeholder="Type to search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        {recentCommands.length > 0 && (
          <>
            <CommandGroup heading="Recently Used">
              {recentCommands.map((shortcut) => {
                const action = keyedNotebookActions[shortcut];
                // Hotkey
                if (isHotkeyAction(shortcut)) {
                  return renderShortcutCommandItem(shortcut, {
                    disabled: action?.disabled,
                    tooltip: action?.tooltip,
                  });
                }
                // Other action
                if (action && !isParentAction(action)) {
                  const isGoToCell = action.label === GO_TO_CELL_LABEL;
                  return renderCommandItem({
                    label: action.label,
                    handle: isGoToCell
                      ? () => setMode("go-to-cell")
                      : action.handleHeadless || action.handle,
                    props: {
                      disabled: action.disabled,
                      tooltip: action.tooltip,
                    },
                    additionalKeywords: action.additionalKeywords,
                    keepOpen: isGoToCell,
                  });
                }
                return null;
              })}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}
        <CommandGroup heading="Commands">
          {hotkeys.iterate().map((shortcut) => {
            if (recentCommandsSet.has(shortcut)) {
              return null; // Don't show recent commands in the main list
            }
            const action = keyedNotebookActions[shortcut];
            return renderShortcutCommandItem(shortcut, {
              disabled: action?.disabled,
              tooltip: action?.tooltip,
            });
          })}
          {notebookActionsWithoutHotkeys.map((action) => {
            if (recentCommandsSet.has(action.label)) {
              return null; // Don't show recent commands in the main list
            }
            const isGoToCell = action.label === GO_TO_CELL_LABEL;
            return renderCommandItem({
              label: action.label,
              handle: isGoToCell
                ? () => setMode("go-to-cell")
                : action.handleHeadless || action.handle,
              props: { disabled: action.disabled, tooltip: action.tooltip },
              additionalKeywords: action.additionalKeywords,
              keepOpen: isGoToCell,
            });
          })}
          {cellActions.map((action) => {
            if (recentCommandsSet.has(action.label)) {
              return null; // Don't show recent commands in the main list
            }
            return renderCommandItem({
              label: `Cell > ${action.label}`,
              handle: action.handleHeadless || action.handle,
              props: { disabled: action.disabled, tooltip: action.tooltip },
              additionalKeywords: action.additionalKeywords,
            });
          })}
        </CommandGroup>
      </CommandList>
    </>
  );
};

export default CommandPalette;
