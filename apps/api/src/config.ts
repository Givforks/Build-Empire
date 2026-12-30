import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().default('build-empire-dev-secret'),
  JWT_SECRET_FILE: z.string().optional(),
  JWT_EXPIRES_IN: z.string().default('8h'),
  DATA_DIR: z.string().default('./data'),
  ADMIN_USERNAME: z.string().default('GivenchiCodes'),
  ADMIN_PASSWORD: z.string().default('Givenchi1@@@@@'),
  ADMIN_PASSWORD_FILE: z.string().optional(),
  SUPERUSER_PASSWORD: z.string().default('TempSuper123!'),
  SUPERUSER_PASSWORD_FILE: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  AUTO_RUN_MIGRATIONS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_PASS_FILE: z.string().optional(),
  SMTP_FROM: z.string().default('no-reply@build-empire.local'),
  SENTRY_DSN: z.string().optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().default('https://openai.com'),
  LLM_MODEL: z.string().default('gpt-4o-mini'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
}

function fromFile(filePath?: string) {
  if (!filePath) return undefined;
  try {
    return fs.readFileSync(filePath, 'utf-8').trim();
  } catch {
    return undefined;
  }
}

const jwtSecret = fromFile(parsed.data.JWT_SECRET_FILE) || parsed.data.JWT_SECRET;
const adminPassword = fromFile(parsed.data.ADMIN_PASSWORD_FILE) || parsed.data.ADMIN_PASSWORD;
const smtpPass = fromFile(parsed.data.SMTP_PASS_FILE) || parsed.data.SMTP_PASS;
const superuserPassword =
  fromFile(parsed.data.SUPERUSER_PASSWORD_FILE) || parsed.data.SUPERUSER_PASSWORD;
const webOrigins = parsed.data.WEB_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const primaryWebOrigin = webOrigins[0] || 'http://localhost:5173';

if (!jwtSecret || jwtSecret.length < 12) {
  throw new Error('JWT secret must be at least 12 characters.');
}

if (parsed.data.NODE_ENV === 'production') {
  if (!process.env.JWT_SECRET && !process.env.JWT_SECRET_FILE) {
    throw new Error('JWT_SECRET or JWT_SECRET_FILE is required in production.');
  }
  if (!process.env.ADMIN_PASSWORD && !process.env.ADMIN_PASSWORD_FILE) {
    throw new Error('ADMIN_PASSWORD or ADMIN_PASSWORD_FILE is required in production.');
  }
  if (!process.env.SUPERUSER_PASSWORD && !process.env.SUPERUSER_PASSWORD_FILE) {
    throw new Error('SUPERUSER_PASSWORD or SUPERUSER_PASSWORD_FILE is required in production.');
  }
}

export const config = {
  ...parsed.data,
  WEB_ORIGIN: primaryWebOrigin,
  WEB_ORIGINS: webOrigins,
  JWT_SECRET: jwtSecret,
  ADMIN_PASSWORD: adminPassword,
  SUPERUSER_PASSWORD: superuserPassword,
  SMTP_PASS: smtpPass,
  DATA_DIR_ABS: path.resolve(process.cwd(), parsed.data.DATA_DIR),
  DB_FILE_ABS: path.resolve(process.cwd(), parsed.data.DATA_DIR, 'db.json'),
};

export type AppConfig = typeof config;
