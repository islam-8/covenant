import { readFileSync, existsSync } from 'node:fs';
import { z } from 'zod';
import 'dotenv/config';

/**
 * Secret resolution: for any SECRET_NAME, if SECRET_NAME_FILE points at a
 * mounted file (Docker secrets / Kubernetes secret volumes / the AWS
 * Secrets Store CSI driver), its contents win over the plain env var.
 * This lets the exact same image run against plaintext .env locally and
 * mounted-file secrets in production without a code change.
 */
function resolveSecret(name: string): string | undefined {
  const filePath = process.env[`${name}_FILE`];
  if (filePath && existsSync(filePath)) {
    return readFileSync(filePath, 'utf-8').trim();
  }
  return process.env[name];
}

const rawEnv = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: process.env.PORT ?? '4000',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'info',
  DATABASE_URL: resolveSecret('DATABASE_URL'),
  REDIS_URL: resolveSecret('REDIS_URL'),
  JWT_ACCESS_SECRET: resolveSecret('JWT_ACCESS_SECRET'),
  JWT_REFRESH_SECRET: resolveSecret('JWT_REFRESH_SECRET'),
  JWT_ACCESS_TTL: process.env.JWT_ACCESS_TTL ?? '15m',
  JWT_REFRESH_TTL: process.env.JWT_REFRESH_TTL ?? '7d',
  CORS_ALLOWED_ORIGINS: process.env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:3000',
  S3_ENDPOINT: process.env.S3_ENDPOINT,
  S3_REGION: process.env.S3_REGION ?? 'us-east-1',
  S3_BUCKET: process.env.S3_BUCKET ?? 'covenant-contracts',
  S3_ACCESS_KEY_ID: resolveSecret('S3_ACCESS_KEY_ID'),
  S3_SECRET_ACCESS_KEY: resolveSecret('S3_SECRET_ACCESS_KEY'),
  S3_FORCE_PATH_STYLE: process.env.S3_FORCE_PATH_STYLE ?? 'true',
  EMBEDDING_SERVICE_URL: process.env.EMBEDDING_SERVICE_URL ?? 'localhost:50051',
  ANTHROPIC_API_KEY: resolveSecret('ANTHROPIC_API_KEY'),
  CLASSIFIER_BACKEND: process.env.CLASSIFIER_BACKEND ?? 'rule_based',
  STRIPE_SECRET_KEY: resolveSecret('STRIPE_SECRET_KEY'),
  STRIPE_WEBHOOK_SECRET: resolveSecret('STRIPE_WEBHOOK_SECRET'),
  STRIPE_PRICE_STARTER: process.env.STRIPE_PRICE_STARTER ?? '',
  STRIPE_PRICE_GROWTH: process.env.STRIPE_PRICE_GROWTH ?? '',
  STRIPE_PRICE_ENTERPRISE: process.env.STRIPE_PRICE_ENTERPRISE ?? '',
  STRIPE_METER_EVENT_NAME: process.env.STRIPE_METER_EVENT_NAME ?? 'contract_pages_processed',
  STRIPE_CHECKOUT_SUCCESS_URL: process.env.STRIPE_CHECKOUT_SUCCESS_URL ?? 'http://localhost:3000/settings/billing?status=success',
  STRIPE_CHECKOUT_CANCEL_URL: process.env.STRIPE_CHECKOUT_CANCEL_URL ?? 'http://localhost:3000/settings/billing?status=cancelled',
  STRIPE_PORTAL_RETURN_URL: process.env.STRIPE_PORTAL_RETURN_URL ?? 'http://localhost:3000/settings/billing',
  EMAIL_PROVIDER: process.env.EMAIL_PROVIDER ?? 'dev',
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT ?? '587',
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASSWORD: resolveSecret('SMTP_PASSWORD'),
  SMTP_FROM: process.env.SMTP_FROM ?? 'notifications@covenant.example',
  OTEL_EXPORTER_OTLP_ENDPOINT: process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318',
  OTEL_SERVICE_NAME: process.env.OTEL_SERVICE_NAME ?? 'covenant-api',
  APP_BASE_URL: process.env.APP_BASE_URL ?? 'http://localhost:3000',
  RATE_LIMIT_MAX_PER_MINUTE: process.env.RATE_LIMIT_MAX_PER_MINUTE ?? '120',
};

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().positive(),
  LOG_LEVEL: z.string().min(1),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be >= 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be >= 16 chars'),
  JWT_ACCESS_TTL: z.string(),
  JWT_REFRESH_TTL: z.string(),
  CORS_ALLOWED_ORIGINS: z.string(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string(),
  S3_BUCKET: z.string(),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.coerce.boolean(),
  EMBEDDING_SERVICE_URL: z.string(),
  ANTHROPIC_API_KEY: z.string().optional(),
  CLASSIFIER_BACKEND: z.enum(['rule_based', 'anthropic']),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_STARTER: z.string(),
  STRIPE_PRICE_GROWTH: z.string(),
  STRIPE_PRICE_ENTERPRISE: z.string(),
  STRIPE_METER_EVENT_NAME: z.string(),
  STRIPE_CHECKOUT_SUCCESS_URL: z.string(),
  STRIPE_CHECKOUT_CANCEL_URL: z.string(),
  STRIPE_PORTAL_RETURN_URL: z.string(),
  EMAIL_PROVIDER: z.enum(['dev', 'smtp']),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string(),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string(),
  OTEL_SERVICE_NAME: z.string(),
  APP_BASE_URL: z.string(),
  RATE_LIMIT_MAX_PER_MINUTE: z.coerce.number().int().positive(),
});

export const env = envSchema.parse(rawEnv);
export type Env = typeof env;
