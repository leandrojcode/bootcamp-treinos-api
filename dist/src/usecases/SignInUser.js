import { prisma } from "../lib/db.js";
import { NotFoundError } from "../errors/index.js";
export class SignInUser {
    // Obrigatoriamente usando Arrow Function exigida no curso
    execute = async (dto) => {
        // Verifica se o usuário de fato existe no banco do Docker
        const user = await prisma.user.findUnique({
            where: { email: dto.email },
        });
        if (!user) {
            throw new NotFoundError("Usuário não encontrado com o e-mail informado.");
        }
        return user;
    };
}
