export const EVIDENCE_BUCKET = "mail-evidence";
export type EvidenceFile = {
  id: string;
  name: string;
  size: number;
  isInline: boolean;
  contentType: string;
  storagePath: string;
  sha256: string;
  error: string;
};
export function evidenceFiles(value: unknown): EvidenceFile[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    if (!v || typeof v !== "object" || typeof v.name !== "string") return [];
    return [{ id: typeof v.id === "string" ? v.id : "", name: v.name, size: typeof v.size === "number" ? v.size : 0,
      isInline: v.isInline === true, contentType: typeof v.contentType === "string" ? v.contentType : "application/octet-stream",
      storagePath: typeof v.storagePath === "string" ? v.storagePath : "", sha256: typeof v.sha256 === "string" ? v.sha256 : "", error: typeof v.error === "string" ? v.error : "" }];
  });
}
export function mailAddresses(value: unknown): Array<{ name: string; address: string }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    const a = v && typeof v === "object" ? v.emailAddress : null;
    return a && typeof a.address === "string" ? [{ name: typeof a.name === "string" ? a.name : "", address: a.address }] : [];
  });
}
export function canPreview(file: EvidenceFile): boolean {
  return ["image/png", "image/jpeg", "image/gif", "image/webp"].includes(file.contentType.toLowerCase());
}
