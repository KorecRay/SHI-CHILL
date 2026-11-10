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
        test: { include: ['src/**/*.test.ts'] },
    };
});
