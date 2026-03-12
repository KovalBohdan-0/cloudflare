import 'dotenv/config';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}. See .env.example.`);
  }
  return value;
}

function optional(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

export const env = {
  PORT: Number(optional('PORT', '3000')),
  NODE_ENV: optional('NODE_ENV', 'development'),
  API_SECRET: requireEnv('API_SECRET'),

  CF_ACCOUNT_ID: requireEnv('CF_ACCOUNT_ID'),
  CF_API_TOKEN: requireEnv('CF_API_TOKEN'), 

  R2_ACCESS_KEY_ID: requireEnv('R2_ACCESS_KEY_ID'),
  R2_SECRET_ACCESS_KEY: requireEnv('R2_SECRET_ACCESS_KEY'),
  R2_BUCKET_NAME: requireEnv('R2_BUCKET_NAME'),
  R2_PUBLIC_URL: optional('R2_PUBLIC_URL'),

  CF_IMAGES_ACCOUNT_HASH: optional('CF_IMAGES_ACCOUNT_HASH'),

  CF_AI_GATEWAY_ID: optional('CF_AI_GATEWAY_ID', 'default'),
  OPENAI_API_KEY: optional('OPENAI_API_KEY'),
  ANTHROPIC_API_KEY: optional('ANTHROPIC_API_KEY'),
} as const;

export type Env = typeof env;
