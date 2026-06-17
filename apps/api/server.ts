import Fastify from "fastify";
import { buildApp } from "./src/create-app.js";
import { env } from "./src/config.js";

const fastify = await buildApp();

fastify.listen({ port: env.port, host: "0.0.0.0" });
