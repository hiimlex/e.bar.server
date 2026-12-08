import supertest from "supertest";
import { server } from "../app";

export const test_agent = supertest(server.app);
