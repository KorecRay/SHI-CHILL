import type { EnrollmentDO } from './EnrollmentDO';
import type { UserDO } from './UserDO';

export interface Env {
    USERS_DB: D1Database;
    COURSES_DB: D1Database;
    USER_DO: DurableObjectNamespace<UserDO>;
    ENROLLMENT_DO: DurableObjectNamespace<EnrollmentDO>;
    AUTH_RATE_LIMITER: RateLimit;
    ASSETS: Fetcher;
    ADMIN_TOKEN?: string;
}

export type AppEnv = { Bindings: Env; Variables: { userId: string; adminId: string } };
