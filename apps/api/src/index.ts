import { buildApp } from "./create-app.js";
import { env } from "./config.js";

const fastify = await buildApp();

try {
  await fastify.listen({ port: env.port, host: "0.0.0.0" });
  console.log(`FluentEdge API listening on http://localhost:${env.port}`);
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
