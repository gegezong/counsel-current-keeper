import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { getDeployment, importBackup } from "@/lib/backup.functions";
import { Button } from "@/components/ui/button";

export function BackupSettings() {
  const qc = useQueryClient();
  const fetchDeployment = useServerFn(getDeployment);
  const runImport = useServerFn(importBackup);
  const deployment = useQuery({ queryKey: ["deployment"], queryFn: () => fetchDeployment() });
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set("file", file);
      return runImport({ data: form });
    },
    onSuccess: (result) => {
      if (!result.ok) { setError(result.error ?? "导入失败"); return; }
      setError(null);
      toast.success(`已导入 ${result.cases} 个事项、${result.mails} 封邮件、${result.files} 个文件`);
      void qc.invalidateQueries();
    },
    onError: () => setError("导入失败，请重试。"),
  });

  return (
    <section className="space-y-4 rounded-lg border bg-card p-6 shadow-paper" aria-label="数据备份">
      <h2 className="font-serif text-lg font-semibold">数据备份与迁移</h2>
      <p className="text-sm leading-6 text-muted-foreground">
        备份是一个 ZIP 文件，包含全部律师名单、事项、邮件记录、台账备注，以及留存的图片和附件。登录账号不在其中，新系统会重新创建管理员。
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="gap-1.5">
          <a href="/api/backup" download>
            <Download className="size-4" />
            下载全部数据备份
          </a>
        </Button>
        {deployment.data?.standalone && (
          <>
            <input
              ref={input}
              type="file"
              accept=".zip,application/zip"
              className="sr-only"
              aria-label="选择备份文件"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) mutation.mutate(file);
              }}
            />
            <Button variant="outline" className="gap-1.5" disabled={mutation.isPending} onClick={() => input.current?.click()}>
              <Upload className="size-4" />
              {mutation.isPending ? "正在导入…" : "导入备份"}
            </Button>
          </>
        )}
      </div>
      {deployment.data?.standalone && (
        <p className="text-xs leading-5 text-muted-foreground">导入只能在还没有任何律师、事项和邮件的全新系统里进行，不会覆盖已有数据。</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
