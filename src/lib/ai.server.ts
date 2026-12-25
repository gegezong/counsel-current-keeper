import { streamResponse } from "@lovable.dev/ai-gateway";

export const CATEGORIES = ["合同审核", "法律咨询", "纠纷诉讼", "合规事务", "文件提交", "其他"] as const;

export interface MailAnalysis {
  summary: string;
  category: string;
  relevant: boolean;
  redactedBody: string;
}

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "category", "relevant", "redacted_body"],
  properties: {
    summary: { type: "string", description: "不超过80字的中文摘要，用于台账的“内容”一栏" },
    category: { type: "string", enum: [...CATEGORIES] },
    relevant: { type: "boolean", description: "这封邮件是否属于需要与法律顾问沟通的事项" },
    redacted_body: { type: "string" },
  },
};

export async function analyzeMail(p: {
  kind: "employee_request" | "lawyer_reply";
  subject: string;
  body: string;
  lawyerName: string;
  lawyerAliases: string[];
}): Promise<MailAnalysis> {
  const system =
    p.kind === "lawyer_reply"
      ? `你是公司法务对接人的助手。下面是外部法律顾问的回信。请：
1. summary：用不超过80字概括律师的答复要点。
2. category：选择最贴近的类别。
3. relevant：固定为 true。
4. redacted_body：输出可以转发给公司内部员工的正文。必须完整保留法律意见的实质内容和原有段落，不要改写、不要增删观点；但必须删除一切能让员工直接联系到律师的信息：律师及其助理的姓名（${[p.lawyerName, ...p.lawyerAliases].filter(Boolean).join("、") || "律师姓名"}）、律所名称、邮箱、电话、手机、传真、微信、地址、网址、签名档、免责声明，以及引用的历史邮件。提到律师本人时一律写“法律顾问”。`
      : `你是公司法务对接人的助手。下面是公司员工发来、希望转交给外部法律顾问的邮件。请：
1. summary：用不超过80字概括员工的诉求。
2. category：选择最贴近的类别。
3. relevant：判断这封邮件是否确实是需要法律顾问处理的事项（广告、通知、闲聊等为 false）。
4. redacted_body：固定输出空字符串。`;

  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    input: [
      { role: "system", content: system },
      { role: "user", content: `主题：${p.subject}\n\n正文：\n${p.body.slice(0, 12000)}` },
    ],
    text: { format: { type: "json_schema", name: "mail_analysis", schema, strict: true } },
  });

  let text = "";
  let completed = false;
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") text += event.delta;
    if (event.type === "response.completed") completed = true;
  }
  if (!completed) throw new Error("AI 未完成处理");
  const parsed = JSON.parse(text) as { summary: string; category: string; relevant: boolean; redacted_body: string };
  return {
    summary: parsed.summary,
    category: parsed.category,
    relevant: parsed.relevant,
    redactedBody: parsed.redacted_body,
  };
}
