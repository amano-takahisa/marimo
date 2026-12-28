/* Copyright 2026 Marimo. All rights reserved. */

import React, { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { getCellNames } from "@/core/cells/cells";
import type { CellId } from "@/core/cells/ids";
import {
  getValidName,
  isInternalCellName,
  normalizeName,
} from "@/core/cells/names";
import { useNotebookDocumentEdit } from "@/core/notebook/document";
import { useOnMount } from "@/hooks/useLifecycle";
import { cn } from "@/utils/cn";
import { Events } from "@/utils/events";

interface Props extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "onKeyDown" | "onBlur"
> {
  value: string;
  onChange: (newName: string) => void;
  placeholder?: string;
  onEnterKey?: () => void;
  onEscapeKey?: () => void;
  onBlur?: () => void;
}

export const NameCellInput: React.FC<Props> = ({
  value,
  onChange,
  placeholder,
  onEnterKey,
  onEscapeKey,
  onBlur,
  className,
  ...props
}) => {
  const ref = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  const inputProps = useCellNameInput(value, onChange);

  // Custom onBlur without React's synthetic events
  // See https://github.com/facebook/react/issues/12363
  useOnMount(() => {
    const input = ref.current;
    if (!input) {
      return;
    }

    const handleBlur = (event: Event) => {
      if (cancelled.current) {
        onBlur?.();
        return;
      }
      inputProps.onBlur(event as Pick<Event, "target">);
      onBlur?.();
    };
    const handleFocus = () => {
      cancelled.current = false;
    };
    input.addEventListener("blur", handleBlur);
    input.addEventListener("focus", handleFocus);
    return () => {
      input.removeEventListener("blur", handleBlur);
      input.removeEventListener("focus", handleFocus);
    };
  });

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && onEscapeKey) {
      event.preventDefault();
      event.stopPropagation();
      cancelled.current = true;
      const input = event.currentTarget;
      onEscapeKey();
      input.blur();
      return;
    }
    Events.onEnter((e: React.KeyboardEvent<HTMLInputElement>) => {
      e.preventDefault();
      e.stopPropagation();
      // WebKit skips blur when the focused input is removed.
      e.currentTarget.blur();
      onEnterKey?.();
    })(event);
  };

  return (
    <Input
      data-testid="cell-name-input"
      value={inputProps.value}
      onChange={inputProps.onChange}
      ref={ref}
      placeholder={placeholder}
      className={cn(
        "shadow-none! hover:shadow-none focus:shadow-none focus-visible:shadow-none",
        className,
      )}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
};

export const NameCellContentEditable: React.FC<{
  cellId: CellId;
  value: string;
  className: string;
}> = ({ value, cellId, className }) => {
  const edit = useNotebookDocumentEdit();
  const inputProps = useCellNameInput(value, (newName) =>
    edit((tx) => tx.setName(cellId, newName)),
  );

  // If the name is the default, don't render the content editable
  if (isInternalCellName(value)) {
    return null;
  }

  return (
    <Tooltip content="Click to rename">
      <span
        className={cn(
          "outline-hidden border hover:border-cyan-500/40 focus:border-cyan-500/40",
          // Prevent layout shift when focusing
          inputProps.focusing ? "" : "text-ellipsis",
          className,
        )}
        contentEditable={true}
        suppressContentEditableWarning={true}
        onChange={inputProps.onChange}
        onBlur={inputProps.onBlur}
        onFocus={inputProps.onFocus}
        onKeyDown={(e) => {
          // Prevent all key presses from triggering hotkeys
          e.stopPropagation();

          // On Enter, blur the input to commit the change
          if (e.key === "Enter" && e.target instanceof HTMLElement) {
            e.target.blur();
          }
        }}
      >
        {value}
      </span>
    </Tooltip>
  );
};

function useCellNameInput(value: string, onChange: (newName: string) => void) {
  const [internalValue, setInternalValue] = useState(value);
  const [focusing, setFocusing] = useState(false);

  useEffect(() => {
    if (!focusing) {
      setInternalValue(value);
    }
  }, [value, focusing]);

  const commit = (rawValue: string) => {
    if (!rawValue.trim()) {
      setInternalValue(value);
      return;
    }

    const newValue = normalizeName(rawValue);
    if (newValue === value) {
      setInternalValue(value);
      return;
    }

    if (isInternalCellName(newValue)) {
      setInternalValue(newValue);
      onChange(newValue);
      return;
    }

    const validName = getValidName(newValue, getCellNames());
    setInternalValue(validName);
    onChange(validName);
  };

  return {
    value: isInternalCellName(internalValue) ? "" : internalValue,
    focusing,
    onChange: (evt: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = evt.target.value;
      const normalized = normalizeName(newValue);
      setInternalValue(normalized);
    },
    onBlur: (evt: Pick<Event, "target">) => {
      if (evt.target instanceof HTMLInputElement) {
        commit(evt.target.value);
        setFocusing(false);
      } else if (evt.target instanceof HTMLSpanElement) {
        const rawValue = evt.target.innerText.trim();
        if (!rawValue) {
          evt.target.innerText = isInternalCellName(value) ? "" : value;
          setInternalValue(value);
        } else {
          commit(rawValue);
        }

        // Scroll to the left after committing to make sure showing the start of the cell name
        evt.target.scrollLeft = 0;
        setFocusing(false);
      }
    },
    onFocus: () => {
      setFocusing(true);
    },
  };
}
