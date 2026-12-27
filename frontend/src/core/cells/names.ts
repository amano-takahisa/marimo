/* Copyright 2026 Marimo. All rights reserved. */

export const DEFAULT_CELL_NAME = "_";

const AUTO_CELL_NAME_ALPHABET = "abcdefghijklmnopqrstuvwxyz";
const AUTO_CELL_NAME_LENGTH = 6;
const AUTO_CELL_NAME_ATTEMPTS = 100;

const DISALLOWED_NAMES = new Set([
  // Generated with `python scripts/print_banned_cell_names.py`
  "__*",
  "marimo",
  "app",
  "False",
  "None",
  "True",
  "__peg_parser__",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield",
  "None",
  // Special case for the setup cell
  "setup",
]);

/**
 * Make's name pythonic - removes spaces, special characters and makes lowercase
 */
export function normalizeName(name: string, lowercase = true): string {
  name = name.trim();
  if (!name) {
    return DEFAULT_CELL_NAME;
  }
  // Cannot start with a number
  if (/^\d/.test(name)) {
    name = `_${name}`;
  }
  name = name.replaceAll(/\W/g, "_");
  return lowercase ? name.toLowerCase() : name;
}

function isAllowedCellName(
  name: string,
  existingNames: ReadonlySet<string>,
): boolean {
  return !existingNames.has(name) && !DISALLOWED_NAMES.has(name);
}

/**
 * Get a non-conflicting name
 */
export function getValidName(name: string, existingNames: string[]): string {
  const set = new Set(existingNames);
  if (isAllowedCellName(name, set)) {
    return name;
  }

  let result = name;
  let count = 1;
  while (!isAllowedCellName(result, set)) {
    result = `${name}_${count}`;
    count++;
  }

  return result;
}

/**
 * Generate unique names like `kxmfpa` for new cells. Every name is six
 * lowercase letters and avoids Python keywords, reserved names, and names
 * already in the document or generated earlier in the same batch.
 */
export function generateCellNames(
  existingNames: Iterable<string>,
  count: number,
  random: () => number = Math.random,
): string[] {
  const taken = new Set(existingNames);
  const names: string[] = [];
  for (let index = 0; index < count; index++) {
    let candidate = "";
    for (let attempt = 0; attempt < AUTO_CELL_NAME_ATTEMPTS; attempt++) {
      candidate = "";
      for (let char = 0; char < AUTO_CELL_NAME_LENGTH; char++) {
        const at = Math.min(
          Math.floor(random() * AUTO_CELL_NAME_ALPHABET.length),
          AUTO_CELL_NAME_ALPHABET.length - 1,
        );
        candidate += AUTO_CELL_NAME_ALPHABET[at];
      }
      if (isAllowedCellName(candidate, taken)) {
        break;
      }
    }
    if (!isAllowedCellName(candidate, taken)) {
      throw new Error("Failed to generate a unique cell name");
    }
    taken.add(candidate);
    names.push(candidate);
  }
  return names;
}

function displayCellPosition(cellIndex: number | undefined): string {
  if (
    cellIndex === undefined ||
    !Number.isInteger(cellIndex) ||
    cellIndex < 0
  ) {
    return "";
  }
  return `cell-${cellIndex}`;
}

/**
 * Print the cell name if differs from DEFAULT_CELL_NAME
 */
export function displayCellName(
  name: string,
  cellIndex: number | undefined,
): string {
  if (isInternalCellName(name)) {
    return displayCellPosition(cellIndex);
  }
  return name;
}

/**
 * Show a cell's position with its name, such as `cell-25 (kxmfpa)`, or just
 * the position while it is unnamed. A cell without a known position shows
 * its name alone, or nothing when unnamed.
 */
export function displayCellLabel(
  name: string | undefined,
  cellIndex: number | undefined,
): string {
  const position = displayCellPosition(cellIndex);
  if (isInternalCellName(name)) {
    return position;
  }
  return position ? `${position} (${name})` : (name ?? "");
}

// Default cell names are "_" and "__" (for backwards compatibility)
export function isInternalCellName(name: string | undefined): boolean {
  if (!name) {
    return true;
  }
  return name === DEFAULT_CELL_NAME || name === "__";
}
