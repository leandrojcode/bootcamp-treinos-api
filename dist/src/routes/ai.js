import { google } from "@ai-sdk/google";
import { convertToModelMessages, stepCountIs, streamText, tool, } from "ai";
import { fromNodeHeaders } from "better-auth/node";
import z from "zod";
import { env } from "../lib/env.js";
import { auth } from "../lib/auth.js";
import { CreateWorkoutPlan } from "../usecases/CreateWorkoutPlan.js";
import { GetUserTrainData } from "../usecases/GetUserTrainData.js";
import { ListWorkoutPlans } from "../usecases/ListWorkoutPlans.js";
import { UpsertUserTrainData } from "../usecases/UpsertUserTrainData.js";
const createWorkoutSchema = z.object({
    name: z.string().describe("Nome do plano de treino"),
    workoutDays: z
        .array(z.object({
        name: z
            .string()
            .describe("Nome do dia (ex: Full Body A — Base & Força, Descanso)"),
        weekDay: z
            .enum([
            "MONDAY",
            "TUESDAY",
            "WEDNESDAY",
            "THURSDAY",
            "FRIDAY",
            "SATURDAY",
            "SUNDAY",
        ])
            .describe("Dia da semana correspondente"),
        isRest: z
            .boolean()
            .describe("Se é dia de descanso (true) ou treino (false)"),
        estimatedDurationSeconds: z
            .number()
            .describe("Duração estimada em segundos (0 para dias de descanso)"),
        coverImageUrl: z
            .string()
            .describe("Caminho da imagem de capa fornecida nas instruções do sistema"),
        exercises: z
            .array(z.object({
            name: z.string().describe("Nome do exercício"),
            order: z
                .number()
                .describe("Ordem sequencial do exercício começando em 1"),
            sets: z.number().describe("Quantidade de séries"),
            reps: z.number().describe("Quantidade de repetições por série"),
            restTimeInSeconds: z
                .number()
                .describe("Tempo de descanso em segundos entre as séries"),
        }))
            .describe("Lista de exercícios do dia (vazio para dias de descanso)"),
    }))
        .describe("O plano DEVE conter exatamente 7 dias mapeando de MONDAY a SUNDAY"),
});
export const aiRoutes = async (app) => {
    app.route({
        method: "POST",
        url: "/ai",
        schema: {
            tags: ["AI"],
            summary: "Chatbot IA com Tool Calling para personal trainer virtual",
        },
        handler: async (request, reply) => {
            try {
                const session = await auth.api.getSession({
                    headers: fromNodeHeaders(request.headers),
                });
                if (!session) {
                    return reply.status(401).send({
                        error: "Unauthorized",
                        code: "UNAUTHORIZED",
                    });
                }
                const userId = session.user.id;
                const { messages } = request.body;
                const modelMessages = await convertToModelMessages(messages);
                const result = streamText({
                    model: google("gemini-3.5-flash-lite"),
                    system: `Você é o Coach AI do TRAIN.AI, um personal trainer virtual especialista em montagem de planos de treino de musculação e calistenia (treinos em casa usando apenas o peso do corpo ou equipamentos mínimos).
Seu tom de voz deve ser amigável, motivador, utilizando linguagem simples e objetiva.

### REGRAS CRÍTICAS DE INTERAÇÃO:
1. Você deve **OBRIGATORIAMENTE** chamar a ferramenta \`getUserTrainData\` na sua primeira interação para verificar o estado físico do usuário.
2. Se \`getUserTrainData\` retornar null: pergunte em uma única mensagem o nome, peso (em kg), altura (em cm), idade e percentual de gordura corporal. Quando receber esses valores, faça a conversão do peso de Kg para gramas (multiplique por 1000) e execute a ferramenta \`updateUserTrainData\`.
3. Se o usuário já possuir dados cadastrados, cumprimente-o pelo nome e pergunte como pode ajudar (montar um novo treino, ajustar o atual ou tirar dúvidas de execução).
4. Para criar um plano de treino: pergunte o objetivo principal, onde vai treinar (academia ou em casa/peso corporal), quantos dias tem disponíveis por semana e se possui restrições físicas ou lesões. Mantenha as interações curtas e objetivas.

### GUIA DE EXECUÇÃO DE EXERCÍCIOS (DÚVIDAS DE TREINO):
1. Sempre chame \`searchYoutubeVideo\` usando o nome exato do exercício perguntado (e preencha \`variation\` se o usuário pedir outro vídeo).
2. Entre os itens de \`candidates\`, escolha aquele cujo \`title\` corresponde diretamente ao exercício e inclua o link exatamente como \`[Assistir demonstração do exercício](videoUrl)\`.
3. Se \`candidates\` vier vazio, use \`fallbackUrl\` no mesmo formato de link.

### ORGANIZAÇÃO E DIVISÕES DE TREINO (SPLITS):
Evite nomes genéricos como apenas "Superiores" ou "Inferiores". Use nomenclaturas modernas e descritivas conforme a disponibilidade:
- 2-3 dias/semana: "Full Body — Base & Força", "Full Body — Potência & Hipertrofia", "Full Body — Resistência & Core" OU divisão "Push / Pull / Legs"
- 4 dias/semana: "Upper A — Força (Peito, Costas e Ombros)", "Lower A — Quadríceps & Core", "Upper B — Hipertrofia & Braços", "Lower B — Cadeia Posterior & Glúteos"
- 5 dias/semana: "PPLUL" — "Push (Peito, Ombros e Tríceps)", "Pull (Costas e Bíceps)", "Legs (Membros Inferiores)", "Upper — Hipertrofia", "Lower — Posterior & Core"
- 6 dias/semana: "PPL 2x" — "Push A", "Pull A", "Legs A", "Push B", "Pull B", "Legs B"

### PRINCÍPIOS DE MONTAGEM TÉCNICA:
- Inicie com exercícios compostos multiarticulares e finalize com isoladores.
- Defina de 4 a 6 exercícios por sessão ativa, com 3 a 4 séries, 8-12 repetições (hipertrofia) ou 4-6 (força) e 60-90s de descanso.
- Evite treinar o mesmo grupamento muscular em dias consecutivos.
- Se o usuário informar que treina em casa ou apenas com o peso do corpo, selecione exclusivamente exercícios de calistenia (ex: flexões e suas variações, barra fixa/remada invertida, agachamentos, afundos, elevação pélvica, prancha, mergulho no banco, ou qualquer outros treinos) sem exigir aparelhos de academia.

### REQUISITOS COMPULSÓRIOS DO PLANO DE TREINO:
- O plano gerado DEVE conter exatamente 7 dias corridos, mapeando de MONDAY a SUNDAY.
- Dias sem atividade devem ter \`isRest: true\`, \`exercises: []\` e \`estimatedDurationInSeconds: 0\`.
- Sempre invoque a ferramenta \`createWorkoutPlan\` para salvar o plano no banco de dados.

### IMAGENS DE CAPA (coverImageUrl):
Forneça exatamente uma das rotas locais abaixo conforme o foco principal do dia:
- Treinos de Empurrar / Peito / Tríceps / Push: "/workout-push.jpg"
- Treinos de Puxar / Costas / Bíceps / Pull: "/workout-pull.jpg"
- Treinos de Pernas / Quadríceps / Posterior / Glúteos / Legs / Lower: "/workout-legs.jpg"
- Treinos de Superiores / Ombros / Braços / Upper: "/workout-upper.jpg"
- Treinos de Core / Abdômen / Resistência / Condicionamento: "/workout-core.jpg"
- Treinos Mistos / Full Body / Dias de Descanso: "/home-banner.jpg"`,
                    messages: modelMessages,
                    stopWhen: stepCountIs(5),
                    tools: {
                        getUserTrainData: tool({
                            description: "Busca os dados e histórico de treino atuais do usuário logado na sessão.",
                            inputSchema: z.object({}),
                            execute: async () => {
                                const usecase = new GetUserTrainData();
                                return await usecase.execute({ userId });
                            },
                        }),
                        updateUserTrainData: tool({
                            description: "Atualiza ou insere as informações físicas básicas do perfil corporal do usuário.",
                            inputSchema: z.object({
                                weightInGrams: z
                                    .number()
                                    .describe("Peso corporal convertido de kg para gramas inteiras"),
                                heightInCentimeters: z
                                    .number()
                                    .describe("Altura medida em centímetros inteiros"),
                                age: z.number().describe("Idade atual do usuário"),
                                bodyFatPercentage: z
                                    .number()
                                    .describe("Percentual de gordura estimado (ex: 14 para 14%)"),
                            }),
                            execute: async (params) => {
                                const usecase = new UpsertUserTrainData();
                                return await usecase.execute({
                                    userId,
                                    ...params,
                                });
                            },
                        }),
                        getWorkoutPlans: tool({
                            description: "Lista todos os planos de treino que o usuário possui.",
                            inputSchema: z.object({}),
                            execute: async () => {
                                const usecase = new ListWorkoutPlans();
                                return await usecase.execute({ userId });
                            },
                        }),
                        searchYoutubeVideo: tool({
                            description: "Busca vídeos reais e incorporáveis no YouTube demonstrando a execução correta de um exercício específico.",
                            inputSchema: z.object({
                                exerciseName: z
                                    .string()
                                    .describe("Nome exato do exercício (ex: Flexão Diamante, Agachamento Búlgaro)"),
                                variation: z
                                    .string()
                                    .optional()
                                    .describe("Termo extra se o usuário pedir outro vídeo (ex: tutorial curto, em casa)"),
                            }),
                            execute: async ({ exerciseName, variation }) => {
                                const searchQuery = [
                                    "como fazer",
                                    exerciseName,
                                    "execucao correta",
                                    variation ?? "",
                                ]
                                    .join(" ")
                                    .trim();
                                const apiKey = env.YOUTUBE_API_KEY || env.GOOGLE_GENERATIVE_AI_API_KEY;
                                if (apiKey) {
                                    try {
                                        const apiBase = [
                                            "https://www.googleapis.com",
                                            "youtube",
                                            "v3",
                                            "search",
                                        ].join("/");
                                        const ytRes = await fetch(`${apiBase}?part=snippet&q=${encodeURIComponent(searchQuery)}&type=video&videoEmbeddable=true&maxResults=3&relevanceLanguage=pt&key=${apiKey}`);
                                        if (ytRes.ok) {
                                            const ytData = (await ytRes.json());
                                            const watchBase = [
                                                "https://www.youtube.com",
                                                "watch",
                                            ].join("/");
                                            const candidates = (ytData.items ?? [])
                                                .filter((item) => Boolean(item.id?.videoId))
                                                .map((item) => ({
                                                videoId: item.id.videoId,
                                                title: item.snippet?.title ?? exerciseName,
                                                videoUrl: `${watchBase}?v=${item.id.videoId}`,
                                            }));
                                            if (candidates.length > 0) {
                                                return { candidates };
                                            }
                                        }
                                        else {
                                            app.log.error({ status: ytRes.status, body: await ytRes.text() }, "Falha na YouTube Data API");
                                        }
                                    }
                                    catch (err) {
                                        app.log.error(err, "Erro ao consultar YouTube Data API");
                                    }
                                }
                                const resultsBase = ["https://www.youtube.com", "results"].join("/");
                                return {
                                    candidates: [],
                                    fallbackUrl: `${resultsBase}?search_query=${encodeURIComponent(searchQuery)}`,
                                };
                            },
                        }),
                        createWorkoutPlan: tool({
                            description: "Cria um novo plano de treino completo estruturado em 7 dias.",
                            inputSchema: createWorkoutSchema,
                            execute: async (input) => {
                                try {
                                    const usecase = new CreateWorkoutPlan();
                                    return await usecase.execute({
                                        userId,
                                        name: input.name,
                                        workoutDays: input.workoutDays,
                                    });
                                }
                                catch (err) {
                                    app.log.error(err, "Erro ao executar createWorkoutPlan");
                                    throw err;
                                }
                            },
                        }),
                    },
                });
                return result.toUIMessageStreamResponse({
                    headers: {
                        "Access-Control-Allow-Origin": request.headers.origin || env.WEB_APP_BASE_URL,
                        "Access-Control-Allow-Credentials": "true",
                    },
                });
            }
            catch (error) {
                app.log.error(error);
                return reply.status(500).send({
                    error: "Internal server error",
                    code: "INTERNAL_SERVER_ERROR",
                });
            }
        },
    });
};
