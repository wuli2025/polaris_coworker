import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

const mobileRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(mobileRoot, "..");

// 手机壳前端:纯静态,打进 dist 后由 Capacitor 装进 WebView。
// 所有后端请求走用户配置的远端 base(见 src/lib/net.ts),不依赖同源。
// 更新端点从仓库根 config/deploy.json 引入，所以开发服务器要允许读到上一级。
export default defineConfig({
  plugins: [vue()],
  base: "./",
  server: {
    port: 1431,
    host: true,
    fs: { allow: [mobileRoot, repoRoot] },
  },
  build: { outDir: "dist", target: "es2020", sourcemap: false },
});
