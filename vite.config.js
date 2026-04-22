import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// https://vitejs.dev/config/
export default defineConfig(function (_a) {
    var mode = _a.mode;
    var env = loadEnv(mode, '.', '');
    return {
        plugins: [react(), tailwindcss()],
        server: {
            port: 3000,
            proxy: {
                '/api': {
                    target: env.VITE_BACKEND_PROXY_TARGET || 'http://localhost:4000',
                    changeOrigin: true,
                },
            },
        }
    };
});
