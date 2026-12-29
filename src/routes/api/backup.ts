import { createFileRoute } from "@tanstack/react-router";

// Staff-only download of every record and stored file as one ZIP, used to move the desk to another server.
export const Route = createFileRoute("/api/backup")({
  server: { handlers: { GET: async () => {
    const { currentStaff } = await import("@/lib/staff-session.server");
    const staff = await currentStaff();
    if (!staff || staff.mustChangePassword) return new Response("请先登录", { status: 401 });
    const { getDb } = await import("@/lib/db.server");
    const { backupEntries } = await import("@/lib/backup.server");
    const { Zip, ZipPassThrough } = await import("fflate");
    const entries = backupEntries(await getDb());
    let zip: InstanceType<typeof Zip> | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        zip = new Zip((error, chunk, final) => {
          if (error) { controller.error(error); return; }
          controller.enqueue(chunk);
          if (final) controller.close();
        });
      },
      // One entry per pull: files are stored uncompressed and passed on as they are read.
      async pull(controller) {
        try {
          const next = await entries.next();
          if (next.done) { zip?.end(); return; }
          const file = new ZipPassThrough(next.value.name);
          zip?.add(file);
          file.push(next.value.bytes, true);
        } catch (error) {
          console.error("Backup failed", error);
          controller.error(error);
        }
      },
    });
    const day = new Date().toISOString().slice(0, 10);
    return new Response(stream, { headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="legal-desk-backup-${day}.zip"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } } },
});
