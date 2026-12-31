import "dotenv/config";
import fastifyCors from "@fastify/cors";
import fastifySwagger from "@fastify/swagger";
import fastifyApiReference from "@scalar/fastify-api-reference";
import Fastify from "fastify";
import pinoPretty from "pino-pretty";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { z } from "zod";
import { env } from "./lib/env.js";
import { auth } from "./lib/auth.js";
import { authRoutes } from "./routes/auth.js";
import { workoutPlanRoutes } from "./routes/WorkoutPlan.js";
import { homeRoutes } from "./routes/home.js";
import { statsRoutes } from "./routes/Stats.js";
import { aiRoutes } from "./routes/ai.js";
import { meRoutes } from "./routes/me.js";

const envToLogger = {
  development: {
    stream: pinoPretty({
      colorize: true,
      translateTime: "HH:MM:ss Z",
      ignore: "pid,hostname",
    }),
  },
  production: true,
  test: false,
};

const app = Fastify({
  logger: envToLogger[env.NODE_ENV],
});

app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

// Configuração do CORS para comunicação com o Frontend
await app.register(fastifyCors, {
  origin: [env.WEB_APP_BASE_URL],
  credentials: true,
});

// Configuração da documentação básica do Swagger (Obrigatório para o Scalar ler os dados)
await app.register(fastifySwagger, {
  openapi: {
    info: {
      title: "Bootcamp Treinos API",
      description: "API para Treinos de Musculação",
      version: "1.0.0",
    },
    servers: [
      {
        description: "API Base URL",
        url: env.API_BASE_URL,
      },
    ],
  },
  transform: jsonSchemaTransform,
});

// Registro do Scalar configurado com múltiplas fontes
await app.register(fastifyApiReference as any, {
  routePrefix: "/docs",
  configuration: {
    sources: [
      {
        title: "Bootcamp Treinos API",
        slug: "bootcamp-treinos-api",
        url: "/swagger.json",
      },
      {
        title: "Auth API",
        slug: "auth-api",
        url: "/api/auth/open-api/generate-schema",
      },
    ],
  },
});

// Registra as rotas de Planos de Treino centralizadas usando o app.register do Fastify
await app.register(workoutPlanRoutes);

// Registra as rotas da Home (Dashboard)
await app.register(homeRoutes);

// Registra as rotas de Estatísticas com o prefixo correto solicitado
await app.register(statsRoutes, { prefix: "/stats" });

// Registra as rotas de autenticação customizadas (antes do catch-all do Better Auth)
await app.register(authRoutes);

// Registra as rotas de IA
await app.register(aiRoutes);

// Registra as rotas de Me
await app.register(meRoutes);

// Rota Inicial de Teste (Hello World)
app.withTypeProvider<ZodTypeProvider>().route({
  method: "GET",
  url: "/",
  schema: {
    description: "Hello World",
    tags: ["Hello World"],
    response: {
      200: z.object({
        message: z.string(),
      }),
    },
  },
  handler: () => {
    return {
      message: "Hello World",
    };
  },
});

// Rota para expor o JSON pro Scalar
app.withTypeProvider<ZodTypeProvider>().route({
  method: "GET",
  url: "/swagger.json",
  schema: {
    hide: true,
  },
  handler: async () => {
    return app.swagger();
  },
});

// Rota de Autenticação universal do Better Auth
app.route({
  method: ["GET", "POST", "PUT", "DELETE"],
  url: "/api/auth/*",
  async handler(request, reply) {
    try {
      const protocol = request.headers["x-forwarded-proto"] || "http";
      const host = request.headers.host || "localhost:3000";
      const fullUrl = `${protocol}://${host}${request.raw.url}`;

      const webHeaders = new Headers();
      Object.entries(request.headers).forEach(([key, value]) => {
        if (value) {
          if (Array.isArray(value)) {
            value.forEach((v) => webHeaders.append(key, v));
          } else {
            webHeaders.set(key, value);
          }
        }
      });

      const webRequest = new Request(fullUrl, {
        method: request.method,
        headers: webHeaders,
        body:
          request.body && request.method !== "GET"
            ? JSON.stringify(request.body)
            : undefined,
      });

      const response = await auth.handler(webRequest);
      return reply.send(response);
    } catch (error) {
      app.log.error(error, "Authentication Error");
      return reply.status(500).send({
        error: "Internal authentication error",
        code: "AUTH_FAILURE",
      });
    }
  },
});

// Inicialização do Servidor
try {
  await app.listen({ port: env.PORT, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
