import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { env } from "../config.js";
import { prisma } from "../lib/prisma.js";
import {
  generateRefreshToken,
  hashPassword,
  hashToken,
  refreshTokenExpiry,
  verifyPassword,
} from "../lib/crypto.js";

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

async function issueTokens(
  fastify: FastifyInstance,
  userId: string,
  email: string,
) {
  const accessToken = fastify.jwt.sign({ sub: userId, email });
  const refreshToken = generateRefreshToken();

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      userId,
      expiresAt: refreshTokenExpiry(env.refreshTokenDays),
    },
  });

  return { accessToken, refreshToken };
}

export async function authRoutes(fastify: FastifyInstance) {
  fastify.post("/v1/auth/register", async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "ValidationError",
        message: parsed.error.errors[0]?.message ?? "Invalid input",
      });
    }

    const { email, password } = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return reply.status(409).send({
        error: "Conflict",
        message: "Email already registered",
      });
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        preferences: {
          create: {},
        },
      },
    });

    const tokens = await issueTokens(fastify, user.id, user.email);
    return reply.status(201).send(tokens);
  });

  fastify.post("/v1/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "ValidationError",
        message: parsed.error.errors[0]?.message ?? "Invalid input",
      });
    }

    const { email, password } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return reply.status(401).send({
        error: "Unauthorized",
        message: "Invalid email or password",
      });
    }

    const tokens = await issueTokens(fastify, user.id, user.email);
    return reply.send(tokens);
  });

  fastify.post("/v1/auth/refresh", async (request, reply) => {
    const parsed = refreshSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "ValidationError",
        message: "refreshToken is required",
      });
    }

    const tokenHash = hashToken(parsed.data.refreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !stored ||
      stored.revoked ||
      stored.expiresAt < new Date()
    ) {
      return reply.status(401).send({
        error: "Unauthorized",
        message: "Invalid or expired refresh token",
      });
    }

    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revoked: true },
    });

    const tokens = await issueTokens(
      fastify,
      stored.user.id,
      stored.user.email,
    );
    return reply.send(tokens);
  });
}
