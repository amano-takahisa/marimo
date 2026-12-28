/* Copyright 2026 Marimo. All rights reserved. */
import { atom } from "jotai";

export const commandPaletteAtom = atom(false);

export type CommandPaletteMode = "commands" | "go-to-cell";

export const commandPaletteModeAtom = atom<CommandPaletteMode>("commands");
