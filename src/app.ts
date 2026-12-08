import { Server } from "./core/server/server";
import dotenv from "dotenv";

dotenv.config({ quiet: true });

const PORT = process.env.PORT || 3000;

export const server = new Server(PORT);

server.start();
