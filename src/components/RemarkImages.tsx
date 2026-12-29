import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { getRemarkImages, removeRemarkImage, uploadRemarkImage } from "@/lib/remark-images.functions";
import { remarkImageProblem } from "@/lib/remark-images";
import { Button } from "@/components/ui/button";

export function RemarkImages({ caseId, editable = false }: { caseId: string; editable?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const fetchImages = useServerFn(getRemarkImages);
  const upload = useServerFn(uploadRemarkImage);
  const remove = useServerFn(removeRemarkImage);
  const images = useQuery({ queryKey: ["remark-images", caseId], queryFn: () => fetchImages({ data: { caseId } }) });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["remark-images", caseId] }); };
  const uploading = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        const form = new FormData(); form.set("caseId", caseId); form.set("file", file);
        await upload({ data: form });
      }
    },
    onSuccess: () => toast.success("图片已保存到该事项"),
    onError: (e) => toast.error(e instanceof Error ? e.message : "图片上传未完成，请重试"),
    onSettled: refresh,
  });
  const removing = useMutation({ mutationFn: (id: string) => remove({ data: { id, caseId } }), onSuccess: refresh, onError: () => toast.error("删除失败，请重试") });
  return <section aria-label="备注图片" className="space-y-3">
    {editable && <>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple className="hidden" aria-label="选择备注图片" onChange={(e) => {
        const files = Array.from(e.target.files ?? []); e.target.value = "";
        const problem = files.map((f) => remarkImageProblem(f.size, f.type)).find(Boolean);
        if (problem) { toast.error(problem); return; }
        if (files.length) uploading.mutate(files);
      }} />
      <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={uploading.isPending || removing.isPending} onClick={() => input.current?.click()}><ImagePlus className="mr-1.5 size-4" />{uploading.isPending ? "上传中…" : "上传备注图片"}</Button><span className="text-xs text-muted-foreground">PNG / JPG / GIF / WebP · 每张不超过 10MB</span></div>
      <p className="text-xs text-muted-foreground">图片上传后立即留存，与文字备注分开保存，可在事项详情查看。</p>
    </>}
    {images.isError && <p className="text-xs text-destructive">图片加载失败，请重新打开重试。</p>}
    {images.isPending && <p className="text-xs text-muted-foreground">正在加载备注图片…</p>}
    {images.data?.length === 0 && !editable && <p className="text-sm text-muted-foreground">暂无备注图片</p>}
    <div className="grid max-h-64 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">{images.data?.map((image) => <div key={image.id} className="relative min-w-0 rounded-lg border bg-background p-2">
      <a href={`/api/remark-images/${image.id}`} target="_blank" rel="noreferrer" aria-label={`查看备注图片 ${image.name}`}><img src={`/api/remark-images/${image.id}`} alt={image.name} width={180} height={112} className="h-28 w-full rounded object-contain bg-muted" loading="lazy" /></a>
      <p className="mt-2 truncate text-xs" title={image.name}>{image.name}</p>
      {editable && <Button type="button" variant="secondary" size="icon" className="absolute right-1 top-1 size-6 rounded-full" aria-label={`删除备注图片 ${image.name}`} disabled={removing.isPending || uploading.isPending} onClick={() => removing.mutate(image.id)}><X className="size-3" /></Button>}
    </div>)}</div>
  </section>;
}