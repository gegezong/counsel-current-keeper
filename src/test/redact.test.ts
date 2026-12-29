import { describe, expect, it } from "vitest";
import { classifySender, combineLawyers, extractCaseNo, findLawyerLeaks, redactLawyerInfo } from "@/lib/redact";

describe("律师名单中的每一位律师都要对员工隐去", () => {
  const all = combineLawyers([
    { name: "王建国", firm: "正信律师事务所", emails: ["wang.jg@lawfirm.cn"], phone: "", aliases: [] },
    { name: "李晓梅", firm: "", emails: ["li@otherfirm.cn"], phone: "021 5555 0000", aliases: ["李助理"] },
  ]);
  it("第二位律师的姓名、邮箱、电话同样被删除并能被检查出来", () => {
    const text = "王建国认为可行，详情可联系李晓梅 li@otherfirm.cn 或 021 5555 0000";
    expect(findLawyerLeaks(text, all)).toEqual(expect.arrayContaining(["王建国", "李晓梅", "li@otherfirm.cn", "021 5555 0000"]));
    expect(findLawyerLeaks(redactLawyerInfo(text, all), all)).toEqual([]);
  });
});

const lawyer = { name: "王建国", emails: ["wang.jg@lawfirm.cn"], aliases: ["正信律师事务所"] };

describe("律师回信转发给员工前必须删除律师联系信息", () => {
  it("删除邮箱、电话、律师姓名和律所名称", () => {
    const text = "建议修改第三条。\n王建国律师\n正信律师事务所\n电话：138-1234-5678 / 010-88886666\n邮箱：wang.jg@lawfirm.cn";
    const out = redactLawyerInfo(text, lawyer);
    expect(out).toContain("建议修改第三条");
    expect(out).not.toContain("王建国");
    expect(out).not.toContain("正信律师事务所");
    expect(out).not.toContain("wang.jg@lawfirm.cn");
    expect(out).not.toContain("1234");
    expect(out).not.toContain("88886666");
    expect(findLawyerLeaks(out, lawyer)).toEqual([]);
  });

  it("草稿中仍有律师信息时能检查出来", () => {
    expect(findLawyerLeaks("请联系 wang.jg@lawfirm.cn", lawyer)).toContain("wang.jg@lawfirm.cn");
    expect(findLawyerLeaks("助理邮箱 li@lawfirm.cn", lawyer)).toContain("li@lawfirm.cn");
    expect(findLawyerLeaks("王建国认为可以签署", lawyer)).toContain("王建国");
    expect(findLawyerLeaks("法律顾问认为可以签署", lawyer)).toEqual([]);
  });
});

describe("邮件识别", () => {
  it("律师邮箱识别为律师回信，公司域名识别为员工来信，其他忽略", () => {
    expect(classifySender("Wang.JG@lawfirm.cn", lawyer.emails, ["corp.com"])).toBe("lawyer");
    expect(classifySender("zhang@corp.com", lawyer.emails, ["corp.com"])).toBe("employee");
    expect(classifySender("ads@spam.com", lawyer.emails, ["corp.com"])).toBe("ignored");
    expect(classifySender("anyone@else.com", lawyer.emails, [])).toBe("employee");
  });

  it("从主题里取出事项编号", () => {
    expect(extractCaseNo("Re: [FW-2026-0012] 合同审核")).toBe("FW-2026-0012");
    expect(extractCaseNo("合同审核")).toBeNull();
  });
});
