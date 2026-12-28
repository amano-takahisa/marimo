/* Copyright 2026 Marimo. All rights reserved. */

import { describe, expect, it } from "vitest";
import {
  DEFAULT_CELL_NAME,
  displayCellLabel,
  displayCellName,
  generateCellNames,
  getValidName,
  normalizeName,
} from "../names";

/** Draw characters from `chars`, six random digits per generated name. */
function randomFrom(chars: string): () => number {
  let index = 0;
  return () => {
    const char = chars[index % chars.length];
    index += 1;
    return (char.charCodeAt(0) - 97 + 0.5) / 26;
  };
}

describe("normalizeName", () => {
  it("should return the default cell name for empty input", () => {
    expect(normalizeName("")).toBe(DEFAULT_CELL_NAME);
    expect(normalizeName(" ")).toBe(DEFAULT_CELL_NAME);
    expect(normalizeName("  ")).toBe(DEFAULT_CELL_NAME);
    expect(normalizeName("   ")).toBe(DEFAULT_CELL_NAME);
  });

  it("should remove special characters and make lowercase", () => {
    expect(normalizeName("Test Name!")).toBe("test_name_");
    expect(normalizeName("Another Name")).toBe("another_name");
    expect(normalizeName("Some name 10")).toBe("some_name_10");
    expect(normalizeName("10 names")).toBe("_10_names");
  });

  it("should remove special characters and not make lowercase", () => {
    expect(normalizeName("Test Name!", false)).toBe("Test_Name_");
  });
});

describe("getValidName", () => {
  it("should return the same name if it is not in the set", () => {
    expect(getValidName("new_name", ["other"])).toBe("new_name");
  });

  it("should return a non-conflicting name", () => {
    expect(getValidName("name", ["name"])).toBe("name_1");
    expect(getValidName("name", ["name_1", "name"])).toBe("name_2");
  });

  it("should avoid names that are in the disallowed set", () => {
    expect(getValidName("None", [])).toBe("None_1");
    expect(getValidName("None", ["None_1"])).toBe("None_2");

    expect(getValidName("marimo", [])).toBe("marimo_1");
    expect(getValidName("app", [])).toBe("app_1");
    expect(getValidName("continue", [])).toBe("continue_1");
  });
});

describe("generateCellNames", () => {
  it("generates unique six-letter lowercase names", () => {
    const names = generateCellNames([], 3, randomFrom("abcdefghijklmnopqr"));
    expect(names).toEqual(["abcdef", "ghijkl", "mnopqr"]);
    for (const name of names) {
      expect(name).toMatch(/^[a-z]{6}$/);
    }
    expect(generateCellNames([], 0)).toEqual([]);
  });

  it("redraws past manual names, keywords, and reserved names", () => {
    expect(
      generateCellNames(["abcdef"], 1, randomFrom("abcdefghijkl")),
    ).toEqual(["ghijkl"]);
    expect(
      generateCellNames([], 1, randomFrom("lambdaimportmarimoabcdef")),
    ).toEqual(["abcdef"]);
  });

  it("redraws collisions within one batch", () => {
    const draws = "abcdefghijklghijklmnopqr";
    expect(generateCellNames(["abcdef"], 2, randomFrom(draws))).toEqual([
      "ghijkl",
      "mnopqr",
    ]);
  });

  it("throws when every draw collides", () => {
    expect(() =>
      generateCellNames(["aaaaaa"], 1, randomFrom("aaaaaa")),
    ).toThrow("Failed to generate a unique cell name");
  });
});

describe("displayCellName", () => {
  it("should return the name if it is not the default cell name", () => {
    expect(displayCellName("custom_name", 1)).toBe("custom_name");
    expect(displayCellName("__abcd", 0)).toBe("__abcd");
  });

  it("should return the HTML cell ID if the name is the default cell name", () => {
    expect(displayCellName(DEFAULT_CELL_NAME, 0)).toBe("cell-0");
    expect(displayCellName(DEFAULT_CELL_NAME, 1)).toBe("cell-1");
    expect(displayCellName("__", 0)).toBe("cell-0");
  });

  it("should not show a negative cell ID when the position is unknown", () => {
    expect(displayCellName(DEFAULT_CELL_NAME, -1)).toBe("");
    expect(displayCellName(DEFAULT_CELL_NAME, undefined)).toBe("");
    expect(displayCellName("custom_name", undefined)).toBe("custom_name");
  });
});

describe("displayCellLabel", () => {
  it("should show the position with the name for named cells", () => {
    expect(displayCellLabel("kxmfpa", 25)).toBe("cell-25 (kxmfpa)");
    expect(displayCellLabel("custom_name", 0)).toBe("cell-0 (custom_name)");
    expect(displayCellLabel("setup", 0)).toBe("cell-0 (setup)");
    expect(displayCellLabel("__abcd", 1)).toBe("cell-1 (__abcd)");
  });

  it("should show only the position for unnamed cells", () => {
    expect(displayCellLabel(DEFAULT_CELL_NAME, 25)).toBe("cell-25");
    expect(displayCellLabel("__", 0)).toBe("cell-0");
    expect(displayCellLabel("", 3)).toBe("cell-3");
    expect(displayCellLabel(undefined, 3)).toBe("cell-3");
  });

  it("should never show cell--1 when the position is unknown", () => {
    expect(displayCellLabel(DEFAULT_CELL_NAME, undefined)).toBe("");
    expect(displayCellLabel(DEFAULT_CELL_NAME, -1)).toBe("");
    expect(displayCellLabel("__", undefined)).toBe("");
    expect(displayCellLabel("kxmfpa", undefined)).toBe("kxmfpa");
    expect(displayCellLabel("kxmfpa", -1)).toBe("kxmfpa");
    expect(displayCellLabel("kxmfpa", Number.NaN)).toBe("kxmfpa");
  });
});
