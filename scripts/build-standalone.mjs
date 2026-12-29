// Builds the version that runs on the company's own server with plain Node.js (no Lovable hosting).
import { spawnSync } from "node:child_process";

const result = spawnSync("npx", ["vite", "build"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, NITRO_PRESET: "node-server" },
});
if (result.status === 0) console.log("\n构建完成。请用 `npm run start:standalone` 启动。");
process.exit(result.status ?? 1);
