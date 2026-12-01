import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { mockApi } from './mock/plugin';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    // 預設啟用 mock API（登入、註冊、課表儲存），除非明確指定 VITE_MOCK=0
    const useMock = env.VITE_MOCK !== '0';
    return {
        plugins: [react(), ...(useMock ? [mockApi()] : [])],
        server: {
            port: 5173,
            proxy: env.VITE_API_PROXY ? { '/api': env.VITE_API_PROXY } : undefined,
        },
        // Two pages: the course-selection site and the admin console (served by the worker at /admin).
        build: {
            rollupOptions: {
                input: {
                    main: fileURLToPath(new URL('./index.html', import.meta.url)),
                    admin: fileURLToPath(new URL('./admin.html', import.meta.url)),
                },
            },
        },
        test: { include: ['tests/**/*.test.ts'] },
    };
});
