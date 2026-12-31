import { fromNodeHeaders } from "better-auth/node";
import z from "zod";
import { auth } from "../lib/auth.js";
import { ErrorSchema } from "../schemas/index.js";
import { GetUserTrainData } from "../usecases/GetUserTrainData.js";
export const meRoutes = async (app) => {
    app.withTypeProvider().route({
        method: "GET",
        url: "/me",
        schema: {
            operationId: "getUserTrainData",
            tags: ["User"],
            summary: "Get current user train data",
            response: {
                200: z
                    .object({
                    userId: z.string(),
                    userName: z.string(),
                    weightInGrams: z.number(),
                    heightInCentimeters: z.number(),
                    age: z.number(),
                    bodyFatPercentage: z.number(),
                })
                    .nullable(),
                401: ErrorSchema,
                500: ErrorSchema,
            },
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
                const getUserTrainData = new GetUserTrainData();
                const result = await getUserTrainData.execute({
                    userId: session.user.id,
                });
                return reply.status(200).send(result);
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
