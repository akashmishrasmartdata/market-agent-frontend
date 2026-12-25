import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The browser calls /api/...; this server forwards those calls to the backend as they are. It adds no key: the browser
// signs in first (the sign-in page) and sends its own token, so a user gets a user's rights and the admin the admin's.
// Settings come from .env (see .env.example).
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  const backend = (env.BACKEND_URL || "http://127.0.0.1:9400").replace(/\/$/, "");
  const host = env.FRONTEND_HOST || "127.0.0.1";
  const port = Number(env.FRONTEND_PORT || 5400);
  const proxy: Record<string, ProxyOptions> = {
    "/api": {
      target: backend,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ""),
      // Predictions and agent turns can take a minute or more.
      timeout: 600_000,
      proxyTimeout: 600_000,
    },
  };
  return {
    plugins: [react(), tailwindcss()],
    server: { host, port, strictPort: true, proxy },
    preview: { host, port, strictPort: true, proxy },
  };
});
