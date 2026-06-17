import fp from "fastify-plugin";
import fjwt from "@fastify/jwt";
import type { FastifyReply, FastifyRequest } from "fastify";
import { env } from "../config.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; email: string };
    user: { sub: string; email: string };
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    optionalAuthenticate: (request: FastifyRequest) => Promise<void>;
  }
}

export default fp(async (fastify) => {
  await fastify.register(fjwt, {
    secret: env.jwtSecret,
    sign: { expiresIn: env.accessTokenTtl },
  });

  fastify.decorate(
    "authenticate",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        await request.jwtVerify();
      } catch {
        return reply.status(401).send({
          error: "Unauthorized",
          message: "Invalid or expired token",
        });
      }
    },
  );

  // Verifies a token when present but never rejects. Used for endpoints that
  // work anonymously (server-provided Groq key) yet personalize when signed in.
  fastify.decorate(
    "optionalAuthenticate",
    async (request: FastifyRequest) => {
      try {
        await request.jwtVerify();
      } catch {
        /* anonymous request — request.user stays undefined */
      }
    },
  );
});
