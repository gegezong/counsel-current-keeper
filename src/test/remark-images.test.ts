import { describe, expect, it } from "vitest";
import { matchesImageType, remarkImageProblem } from "../lib/remark-images";

describe("备注图片留存校验", () => {
  it("只接收不超过10MB的受支持图片", () => {
    expect(remarkImageProblem(10 * 1024 * 1024, "image/png")).toBeNull();
    expect(remarkImageProblem(10 * 1024 * 1024 + 1, "image/png")).not.toBeNull();
    expect(remarkImageProblem(0, "image/png")).not.toBeNull();
    expect(remarkImageProblem(100, "image/svg+xml")).not.toBeNull();
    for (const type of ["image/jpeg", "image/gif", "image/webp"]) expect(remarkImageProblem(100, type)).toBeNull();
  });
  it("拒绝伪装成图片的文件", () => {
    expect(matchesImageType(new TextEncoder().encode("<script>bad</script>"), "image/png")).toBe(false);
    expect(matchesImageType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), "image/png")).toBe(true);
    expect(matchesImageType(new Uint8Array([255, 216, 255]), "image/jpeg")).toBe(true);
    expect(matchesImageType(new TextEncoder().encode("GIF89a"), "image/gif")).toBe(true);
    expect(matchesImageType(new TextEncoder().encode("RIFF1234WEBP"), "image/webp")).toBe(true);
    expect(matchesImageType(new TextEncoder().encode("RIFF1234HTML"), "image/webp")).toBe(false);
  });
});