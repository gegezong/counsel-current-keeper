import { describe, expect, it } from "vitest";
import { mailboxFromContext } from "@/lib/mailbox";

describe("识别当前连接的对接邮箱", () => {
  it("从 Outlook 返回信息中取出邮箱地址", () => {
    expect(
      mailboxFromContext("https://graph.microsoft.com/v1.0/$metadata#users('yangege201012%40outlook.com')/mailFolders/$entity"),
    ).toBe("yangege201012@outlook.com");
  });
  it("取不到邮箱地址时返回空，而不是显示内部编号", () => {
    expect(mailboxFromContext("https://graph.microsoft.com/v1.0/$metadata#users('3aa92f7f3bb2f49e')/mailFolders/$entity")).toBeNull();
    expect(mailboxFromContext(undefined)).toBeNull();
  });
});
