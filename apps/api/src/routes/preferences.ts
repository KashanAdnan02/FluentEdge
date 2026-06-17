import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { encryptSecret } from "../lib/crypto.js";

const updatePreferencesSchema = z.object({
  language: z.string().min(2).max(10).optional(),
  autoCheck: z.boolean().optional(),
  showInlineHighlights: z.boolean().optional(),
  debounceMs: z.number().int().min(250).max(2500).optional(),
  enabledSites: z.array(z.string()).optional(),
  groqApiKey: z.string().min(20).max(256).optional().or(z.literal("")),
});

export async function preferencesRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/v1/preferences",
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const userId = request.user.sub;
      const prefs = await prisma.userPreference.findUnique({
        where: { userId },
      });

      if (!prefs) {
        return reply.status(404).send({
          error: "NotFound",
          message: "Preferences not found",
        });
      }

      return reply.send({
        language: prefs.language,
        autoCheck: prefs.autoCheck,
        enabledSites: prefs.enabledSites as string[],
        debounceMs: prefs.debounceMs,
        showInlineHighlights: prefs.showInlineHighlights,
        hasGroqApiKey: Boolean(prefs.groqApiKeyEncrypted),
      });
    },
  );

  fastify.put(
    "/v1/preferences",
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const parsed = updatePreferencesSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "ValidationError",
          message: parsed.error.errors[0]?.message ?? "Invalid input",
        });
      }

      const userId = request.user.sub;
      const {
        groqApiKey,
        language,
        autoCheck,
        showInlineHighlights,
        debounceMs,
        enabledSites,
      } = parsed.data;
      const encryptedGroq =
        groqApiKey && groqApiKey.length > 0 ? encryptSecret(groqApiKey) : null;

      const updateData: {
        language?: string;
        autoCheck?: boolean;
        showInlineHighlights?: boolean;
        debounceMs?: number;
        enabledSites?: string[];
        groqApiKeyEncrypted?: string | null;
        groqApiKeyIv?: string | null;
      } = {
        language,
        autoCheck,
        showInlineHighlights,
        debounceMs,
        enabledSites,
      };
      if (groqApiKey !== undefined) {
        updateData.groqApiKeyEncrypted = encryptedGroq?.encrypted ?? null;
        updateData.groqApiKeyIv = encryptedGroq?.iv ?? null;
      }

      const prefs = await prisma.userPreference.upsert({
        where: { userId },
        create: {
          userId,
          ...updateData,
          enabledSites: enabledSites ?? [],
        },
        update: updateData,
      });

      return reply.send({
        language: prefs.language,
        autoCheck: prefs.autoCheck,
        enabledSites: prefs.enabledSites as string[],
        debounceMs: prefs.debounceMs,
        showInlineHighlights: prefs.showInlineHighlights,
        hasGroqApiKey: Boolean(prefs.groqApiKeyEncrypted),
      });
    },
  );
}
