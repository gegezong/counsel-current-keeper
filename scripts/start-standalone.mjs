// Starts the self-hosted desk: loads the settings file, runs the web server and syncs the mailbox every 10 minutes.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const envFile = resolve(process.env.LEGAL_DESK_ENV ?? ".env.standalone.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
else console.warn(`未找到配置文件 ${envFile}，请先把 standalone.env.example 复制为 .env.standalone.local 并填写。`);

process.env.DATA_DIR ||= "./data.local";
process.env.PORT ||= "3000";
process.env.APP_BASE_URL ||= `http://localhost:${process.env.PORT}`;

const problems = [];
if ((process.env.SESSION_SECRET ?? "").length < 32 || process.env.SESSION_SECRET.startsWith("请")) problems.push("SESSION_SECRET 需要是至少 32 位的随机字符串");
if ((process.env.CRON_SECRET ?? "").length < 16 || process.env.CRON_SECRET.startsWith("请")) problems.push("CRON_SECRET 需要是至少 16 位的随机字符串");
if (problems.length > 0) {
  console.error(`配置不完整：\n- ${problems.join("\n- ")}`);
  process.exit(1);
}

const entry = resolve(".output/server/index.mjs");
if (!existsSync(entry)) {
  console.error("还没有构建，请先运行 npm run build:standalone");
  process.exit(1);
}
await import(pathToFileURL(entry).href);
console.log(`法务对接台已启动：${process.env.APP_BASE_URL}（数据目录 ${resolve(process.env.DATA_DIR)}）`);

const minutes = Math.max(1, Number(process.env.SYNC_INTERVAL_MINUTES ?? "10") || 10);
async function sync() {
  try {
    const response = await fetch(`http://127.0.0.1:${process.env.PORT}/api/public/hooks/sync-mail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    if (!response.ok) console.error(`[同步] 失败 ${response.status}`);
  } catch (error) {
    console.error("[同步] 无法连接本机服务", error);
  }
}
setTimeout(sync, 30_000);
setInterval(sync, minutes * 60_000);
