import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

vi.mock("@/lib/outlook.server", () => ({
  listInboxSince: vi.fn(async () => [{
    id: "rule-test-message",
    receivedDateTime: "2026-12-29T07:00:00Z",
    from: { emailAddress: { address: "lawyer@example.test", name: "王建国" } },
    subject: "合同回复",
    body: { content: "建议修改第三条，其他条款可以保留。\n王建国律师\n电话：138-1234-5678\n邮箱：lawyer@example.test" },
    hasAttachments: false,
  }]),
  listAttachments: vi.fn(async () => []),
}));
import { runSync } from "@/lib/sync.server";

// A tiny query double for an unmatched lawyer reply: no writes outside this test.
function database() {
  const inserted: Record<string, unknown>[] = [];
  const from = (table: string) => {
    const result = table === "app_settings"
      ? { sync_cursor: "2026-12-28T00:00:00Z", internal_domains: ["highfashion.com.hk"] }
      : table === "lawyers"
        ? [{ name: "王建国", firm: "正信律所", emails: ["lawyer@example.test"], phone: "138-1234-5678", aliases: [], is_default: true }]
        : null;
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      single: async () => ({ data: result, error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      update: () => chain,
      insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null }; },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: result, error: null }).then(resolve),
    };
    return chain;
  };
  return { db: { from } as unknown as SupabaseClient<Database>, inserted };
}

describe("纯规则邮件处理", () => {
  it("保留法律意见、隐去律师信息并保存草稿，不依赖 AI", async () => {
    const { db, inserted } = database();
    const result = await runSync(db);
    expect(result.ok).toBe(true);
    expect(result.added).toBe(1);
    const mail = inserted[0];
    expect(mail?.["forward_body"]).toContain("建议修改第三条，其他条款可以保留。");
    expect(mail?.["forward_body"]).not.toContain("王建国");
    expect(mail?.["forward_body"]).not.toContain("lawyer@example.test");
    expect(mail?.["forward_body"]).not.toContain("138-1234-5678");
    expect(mail?.["ai_summary"]).toContain("建议修改第三条");
    expect(mail?.["forward_to"]).toEqual([]);
  });
});
