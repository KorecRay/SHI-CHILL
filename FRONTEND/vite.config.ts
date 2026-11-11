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
            // The backend's CORS allowlist names http://localhost:5173, so a silent fallback port would fail every API call.
            port: 5173,
            strictPort: true,
            proxy: env.VITE_API_PROXY ? { '/api': env.VITE_API_PROXY } : undefined,
        },
        test: { include: ['src/**/*.test.ts'] },
    };
});
