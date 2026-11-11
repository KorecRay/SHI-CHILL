export class ApiError extends Error {
    constructor(
        public readonly status: number,
        message: string,
        public readonly data: unknown = null,
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

const BASE = import.meta.env.VITE_API_BASE ?? '';

let tokenProvider: () => string | null = () => null;
let unauthorizedHandler: () => void = () => { };

export function configureClient(opts: { getToken: () => string | null; onUnauthorized: () => void }) {
    tokenProvider = opts.getToken;
    unauthorizedHandler = opts.onUnauthorized;
}

export async function request(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    opts: { query?: Record<string, string | number | undefined>; body?: unknown } = {},
): Promise<unknown> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.query ?? {})) {
        if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    const url = `${BASE}${path}${qs.toString() ? `?${qs}` : ''}`;
    const headers: Record<string, string> = {};
    const token = tokenProvider();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    let res: Response;
    try {
        res = await fetch(url, {
            method,
            headers,
            body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        });
    } catch {
        throw new ApiError(0, '無法連線到伺服器');
    }

    const text = await res.text();
    let data: unknown = null;
    if (text) {
        try {
            data = JSON.parse(text);
        } catch {
            data = null;
        }
    }
    if (!res.ok) {
        if (res.status === 401 && token) unauthorizedHandler();
        const msg = isRecord(data) && typeof data.error === 'string' ? data.error : `請求失敗 (${res.status})`;
        throw new ApiError(res.status, msg, data);
    }
    return data;
}

export function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}
