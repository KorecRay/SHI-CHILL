import type { UserDO } from './UserDO';

export interface Env {
  USERS_DB: D1Database;
  COURSES_DB: D1Database;
  USER_DO: DurableObjectNamespace<UserDO>;
  JWT_SECRET: string;
  ALLOWED_ORIGINS: string;
}

export type AppEnv = { Bindings: Env; Variables: { userId: string } };
