// vite.config.ts
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Disable sourcemap via env if needed
const DISABLE_SOURCEMAP =
  String(process.env.DISABLE_SOURCEMAP || "").toLowerCase() === "true";

// Replit gives dynamic PORT (fallback 5173)
const DEV_PORT = Number(process.env.PORT || 5173);

export default defineConfig(({ command }) => {
  const isDev = command === "serve";

  return {
    // 🧱 Root for client build
    root: "client",

    plugins: [react(), isDev ? expressPlugin() : undefined].filter(
      Boolean,
    ) as Plugin[],

    resolve: {
      alias: {
        "@": path.resolve(__dirname, "client"),
        "@shared": path.resolve(__dirname, "shared"),
      },
    },

    base: "/",

    server: {
      host: true, // 0.0.0.0 (required for Replit)
      port: DEV_PORT,
      strictPort: false,
      allowedHosts: [".replit.dev", ".repl.co", "localhost"],
      hmr: { clientPort: 443 },
      cors: true,

      // ✅ Add safe CSP headers to prevent preview block
      headers: {
        "Content-Security-Policy":
          "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; " +
          "script-src 'self' https: 'unsafe-inline' 'unsafe-eval'; " +
          "style-src 'self' https: 'unsafe-inline'; " +
          "img-src 'self' data: blob: https:; " +
          "connect-src 'self' https: wss:; " +
          "font-src 'self' data: https:;",
      },
    },

    preview: {
      host: true,
      port: DEV_PORT,
      allowedHosts: [".replit.dev", ".repl.co", "localhost"],
      headers: {
        "Content-Security-Policy":
          "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; " +
          "script-src 'self' https: 'unsafe-inline' 'unsafe-eval'; " +
          "style-src 'self' https: 'unsafe-inline'; " +
          "img-src 'self' data: blob: https:; " +
          "connect-src 'self' https: wss:; " +
          "font-src 'self' data: https:;",
      },
    },

    optimizeDeps: {
      exclude: ["razorpay"],
    },

    build: {
      outDir: "dist",
      emptyOutDir: true,
      minify: "esbuild",
      sourcemap: command === "serve" ? true : !DISABLE_SOURCEMAP,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules")) return "vendor";
          },
        },
      },
      chunkSizeWarningLimit: 1500,
    },

    css: {
      devSourcemap: true,
    },
  };
});

// ---- Dev-only Express bridge (server/index.ts) ----
function expressPlugin(): Plugin {
  return {
    name: "express-plugin",
    apply: "serve",
    async configureServer(viteServer) {
      const serverPath = path.resolve(process.cwd(), "server/index.ts");

      let srv: any;
      try {
        srv = await viteServer.ssrLoadModule(serverPath);
      } catch (err) {
        console.error("❌ Failed to load server with SSR:", err);
        try {
          srv = await import(serverPath);
        } catch (e) {
          console.error("❌ Failed to import server:", e);
          srv = {
            createServer: () => (req: any, res: any, next: any) => next(),
            initializeSocket: () => {},
          };
        }
      }

      const createServer =
        srv.createServer ||
        srv.default ||
        (() => (req: any, res: any, next: any) => next());
      const initializeSocket = srv.initializeSocket || (() => {});

      const app =
        typeof createServer === "function" ? createServer() : createServer;

      if (viteServer.httpServer) {
        initializeSocket(viteServer.httpServer);
        console.log("🔌 Socket.io initialized in Vite dev server");
      }

      // Mount backend routes to Vite dev middleware
      viteServer.middlewares.use(app);
    },
  };
}
