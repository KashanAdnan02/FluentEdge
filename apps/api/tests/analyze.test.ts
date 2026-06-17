import { describe, expect, it } from "vitest";
import {
  parseGroqResponse,
  validateSuggestions,
} from "../src/services/analyze.js";

describe("parseGroqResponse", () => {
  it("parses valid JSON suggestions", () => {
    const content = `{"suggestions":[{"offset":4,"length":4,"original":"thier","replacement":"their","type":"spelling","message":"Did you mean their?"}]}`;
    const result = parseGroqResponse(content);
    expect(result).toHaveLength(1);
    expect(result[0]?.replacement).toBe("their");
    expect(result[0]?.original).toBe("thier");
  });

  it("returns empty array for invalid JSON", () => {
    expect(parseGroqResponse("not json")).toEqual([]);
  });
});

describe("validateSuggestions", () => {
  it("filters out-of-bounds suggestions", () => {
    const text = "hello world";
    const result = validateSuggestions(
      [
        {
          offset: 0,
          length: 5,
          original: "hello",
          replacement: "Hello",
          type: "grammar",
          message: "Capitalize",
        },
        {
          offset: 20,
          length: 3,
          original: "zzz",
          replacement: "x",
          type: "spelling",
          message: "bad",
        },
      ],
      text,
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.offset).toBe(0);
  });

  it("re-derives a wrong offset from the original text", () => {
    const text = "I have thier book";
    const result = validateSuggestions(
      [
        {
          offset: 0,
          length: 5,
          original: "thier",
          replacement: "their",
          type: "spelling",
          message: "spelling",
        },
      ],
      text,
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.offset).toBe(7);
    expect(result[0]?.length).toBe(5);
  });
});
