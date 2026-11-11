import type { UserDO } from './UserDO';

export interface Env {
    USERS_DB: D1Database;
    COURSES_DB: D1Database;
    USER_DO: DurableObjectNamespace<UserDO>;
    AUTH_RATE_LIMITER: RateLimit;
}

export type AppEnv = { Bindings: Env; Variables: { userId: string } };
