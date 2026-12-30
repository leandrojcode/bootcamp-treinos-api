import "dotenv/config";
import { z } from "zod";

const cleanEnv = (value: unknown) => {
  if (typeof value !== "string") return undefined;
  const cleaned = value
    .trim()
    .replace(/[,;]+$/, "")
    .replace(/^['"]+|['"]+$/g, "")
    .trim();
  return cleaned === "" ? undefined : cleaned;
};

const envSchema = z.object({
  PORT: z.preprocess(cleanEnv, z.coerce.number().default(3000)),
  DATABASE_URL: z.preprocess(
    cleanEnv,
    z
      .string()
      .refine(
        (value) =>
          value.startsWith("postgresql://") || value.startsWith("postgres://"),
        "DATABASE_URL deve começar com postgresql:// ou postgres://",
      ),
  ),
  BETTER_AUTH_SECRET: z.preprocess(cleanEnv, z.string().min(1)),
  API_BASE_URL: z.preprocess(
    cleanEnv,
    z.url().default("http://localhost:3000"),
  ),
  GOOGLE_CLIENT_ID: z.preprocess(cleanEnv, z.string().min(1)),
  GOOGLE_CLIENT_SECRET: z.preprocess(cleanEnv, z.string().min(1)),
  GOOGLE_GENERATIVE_AI_API_KEY: z.preprocess(cleanEnv, z.string().default("")),
  YOUTUBE_API_KEY: z.preprocess(cleanEnv, z.string().optional().default("")),
  OPENAI_API_KEY: z.preprocess(cleanEnv, z.string().optional().default("")),
  WEB_APP_BASE_URL: z.preprocess(
    cleanEnv,
    z.url().default("http://localhost:3001"),
  ),
  NODE_ENV: z.preprocess(
    cleanEnv,
    z.enum(["development", "production", "test"]).default("development"),
  ),
});

export const env = envSchema.parse(process.env);
