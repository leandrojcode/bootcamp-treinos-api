import { prisma } from "../lib/auth.js";
export class UpsertUserTrainData {
    async execute(input) {
        // Atualiza os dados físicos do usuário no banco
        const updatedUser = await prisma.user.update({
            where: {
                id: input.userId,
            },
            data: {
                weightInGrams: input.weightInGrams,
                heightInCentimeters: input.heightInCentimeters,
                age: input.age,
                bodyFatPercentage: input.bodyFatPercentage,
            },
        });
        // Retorna os dados garantindo a tipagem para o TypeScript
        return {
            userId: updatedUser.id,
            weightInGrams: updatedUser.weightInGrams ?? input.weightInGrams,
            heightInCentimeters: updatedUser.heightInCentimeters ?? input.heightInCentimeters,
            age: updatedUser.age ?? input.age,
            bodyFatPercentage: updatedUser.bodyFatPercentage ?? input.bodyFatPercentage,
        };
    }
}
