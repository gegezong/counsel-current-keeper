import { expect, it } from "vitest";
import { hashPassword, randomPassword, verifyPassword } from "@/lib/password.server";

it("密码只保存成不同盐的慢哈希，验证时拒绝错误密码", async () => {
  const password = randomPassword();
  const a = await hashPassword(password);
  const b = await hashPassword(password);
  expect(a).not.toContain(password);
  expect(a).not.toBe(b);
  expect(await verifyPassword(password, a)).toBe(true);
  expect(await verifyPassword(`${password}x`, a)).toBe(false);
});
