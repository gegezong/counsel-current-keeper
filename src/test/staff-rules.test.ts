import { describe, expect, it } from "vitest";
import { canChangeStaffState } from "@/lib/staff-rules";

describe("共用邮箱的对接人管理", () => {
  it("不能停用自己的账号，避免把自己锁在系统外", () => {
    expect(canChangeStaffState("a", "a", false)).toBe(false);
  });
  it("受邀对接人可以停用离职对接人并重新启用", () => {
    expect(canChangeStaffState("a", "b", false)).toBe(true);
    expect(canChangeStaffState("a", "b", true)).toBe(true);
  });
});
