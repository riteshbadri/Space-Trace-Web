import react from "@vitejs/plugin-react";
import cesium from "vite-plugin-cesium";
import { defineConfig } from "vite";
export default defineConfig({
    plugins: [react(), cesium()],
    resolve: {
        dedupe: ["cesium", "@cesium/engine", "@cesium/widgets"]
    },
    server: {
        port: 5173,
        proxy: {
            "/satellites": "http://localhost:8080"
        }
    }
});
