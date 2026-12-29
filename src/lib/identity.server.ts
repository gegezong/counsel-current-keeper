import { IdentityError, IdentityServiceClient } from "@lovableapis/identity";
import { lovable } from "@/integrations/lovable.server";

export function getIdentity(): IdentityServiceClient {
  return new IdentityServiceClient({
    accessTokenProvider: lovable.auth.service.accessTokenProvider({ resource: "https://identity.lovableapis.com" }),
  });
}

export function identityErrorMessage(error: unknown): string {
  if (error instanceof IdentityError) {
    if (error.reason === "ORIGIN_NOT_PUBLISHED" || error.reason === "ORIGIN_NOT_REGISTERED") {
      return "请先发布最新版本，再从正式网站邀请对接人；预览页面不能发送邀请。";
    }
    if (error.reason === "EMAIL_ALREADY_EXISTS") return "这个邮箱已有账号，请在人员名单中查看；对方可直接登录。";
    if (error.reason === "INVITATION_LIMIT_EXCEEDED") return "邀请次数已达上限，请稍后重试，或在项目的用户管理中检查待接受邀请。";
    if (error.code === "RESOURCE_EXHAUSTED") return "账号服务暂时繁忙，请稍后再试。";
  }
  console.error("Staff management failed", error);
  return "人员管理操作失败，请稍后重试。";
}
