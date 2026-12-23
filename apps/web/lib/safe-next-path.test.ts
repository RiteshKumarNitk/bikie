import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next-path";

describe("safeNextPath", () => {
  it("allows a plain same-origin path", () => {
    expect(safeNextPath("/dashboard/trips")).toBe("/dashboard/trips");
  });

  it("allows a same-origin path with a query string", () => {
    expect(safeNextPath("/dashboard?tab=upcoming")).toBe("/dashboard?tab=upcoming");
  });

  it("rejects null/missing", () => {
    expect(safeNextPath(null)).toBeNull();
  });

  it("rejects an absolute URL to another origin", () => {
    expect(safeNextPath("https://evil.example/phish")).toBeNull();
  });

  it("rejects a protocol-relative URL (//host)", () => {
    expect(safeNextPath("//evil.example/phish")).toBeNull();
  });

  it("rejects a backslash protocol-relative URL (/\\host), which some browsers also treat as off-origin", () => {
    expect(safeNextPath("/\\evil.example")).toBeNull();
  });

  it("rejects a javascript: URL", () => {
    expect(safeNextPath("javascript:alert(1)")).toBeNull();
  });

  it("rejects a bare domain with no leading slash", () => {
    expect(safeNextPath("evil.example")).toBeNull();
  });
});
