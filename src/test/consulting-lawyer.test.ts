import { describe, expect, it } from "vitest";
import { isLawyerNameUnchanged, lawyerIdForName, withCurrentLawyerName } from "@/lib/consulting-lawyer";

describe("咨询律师姓名关联", () => {
  it("设置改为王勇后关联台账显示王勇，不改写原姓名", () => {
    const original = { consult_lawyer: "wang lvshi", consulting_lawyer: { name: "王勇" } };
    expect(withCurrentLawyerName(original).consult_lawyer).toBe("王勇");
    expect(original.consult_lawyer).toBe("wang lvshi");
  });
  it("未关联或律师已删除时保留历史或手工姓名", () => {
    expect(withCurrentLawyerName({ consult_lawyer: "历史律师", consulting_lawyer: null }).consult_lawyer).toBe("历史律师");
  });
  it("编辑台账时仅将唯一的名单姓名关联到律师", () => {
    expect(lawyerIdForName([{ id: "one", name: "王勇" }], "王勇")).toBe("one");
    expect(lawyerIdForName([{ id: "one", name: "王勇" }], "手工律师")).toBeNull();
    expect(lawyerIdForName([{ id: "one", name: "王勇" }, { id: "two", name: "王勇" }], "王勇")).toBeNull();
  });
  it("只改备注或部门时保留原律师姓名，真正换律师时才改写", () => {
    const record = { consult_lawyer: "wang lvshi", consulting_lawyer: { name: "王勇" } };
    expect(isLawyerNameUnchanged(record, "王勇")).toBe(true);
    expect(isLawyerNameUnchanged(record, "wang lvshi")).toBe(true);
    expect(isLawyerNameUnchanged(record, "其他律师")).toBe(false);
  });
});