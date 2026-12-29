import { describe, expect, it } from "vitest";
import { canChangeStaffState, isValidUsername, passwordProblem } from "@/lib/staff-rules";

describe("staff rules", () => {
  it("does not let a liaison disable their own account", () => {
    expect(canChangeStaffState("a", "a", false)).toBe(false);
    expect(canChangeStaffState("a", "b", false)).toBe(true);
    expect(canChangeStaffState("a", "a", true)).toBe(true);
  });

  it("refuses passwords shorter than 12 characters", () => {
    expect(passwordProblem("elevenchars")).not.toBeNull();
    expect(passwordProblem("twelve-chars")).toBeNull();
  });

  it("accepts only simple lower-case sign-in names", () => {
    expect(isValidUsername("admin")).toBe(true);
    expect(isValidUsername("li.na_01")).toBe(true);
    expect(isValidUsername("ab")).toBe(false);
    expect(isValidUsername("Admin")).toBe(false);
    expect(isValidUsername("a b c")).toBe(false);
  });
});
