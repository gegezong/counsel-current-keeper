export const MAX_REMARK_IMAGE_SIZE = 10 * 1024 * 1024;
export const REMARK_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export function remarkImageProblem(size: number, type: string): string | null {
  if (size <= 0 || size > MAX_REMARK_IMAGE_SIZE) return "每张图片须大于 0 且不超过 10MB";
  if (!REMARK_IMAGE_TYPES.includes(type)) return "仅支持 PNG、JPG、GIF、WebP 图片";
  return null;
}
export function matchesImageType(bytes: Uint8Array, type: string): boolean {
  const text = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
  if (type === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/gif") return ["GIF87a", "GIF89a"].includes(text(0, 6));
  return type === "image/webp" && text(0, 4) === "RIFF" && text(8, 12) === "WEBP";
}