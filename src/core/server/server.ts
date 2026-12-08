import cors from "cors";
import express, { Application } from "express";
import mongoose from "mongoose";
import cookieParser from "cookie-parser";
import { routers } from "./routes";
import { JWT_SECRET } from "types";
import { is_origin_allowed, parse_allowed_origins } from "@utils/allowed_origins";

export class Server {
	app!: Application;
	port!: number | string;
	// Browser origins allowed by CORS (FRONTEND_URL, comma-separated, `*` as wildcard)
	allowed_origins: RegExp[] = parse_allowed_origins();
	corsOptions: cors.CorsOptions = {
		origin: (origin, callback) =>
			callback(null, is_origin_allowed(origin, this.allowed_origins)),
		credentials: true,
	};

	constructor(port: number | string) {
		this.app = express();
		this.port = port;

		// Render (and most hosts) put one reverse proxy in front of the app
		this.app.set("trust proxy", 1);

		this.set_middlewares();
		this.init_routes();

		this.connect_mongo_db();
	}

	start(): void {
		if (process.env.NODE_ENV !== "test") {
			this.app.listen(this.port, (error?: Error) => {
				// A failed listen (port in use, no permission) must stop the process
				if (error) {
					throw error;
				}

				console.log(`Server started at port ${this.port}`);
			});
		}
	}

	private init_routes(): void {
		routers.forEach((router) => {
			this.app.use(router);
		});
	}

	private set_middlewares(): void {
		this.app.use(express.json());
		// Handlers read req.body unconditionally: a request without a JSON body gets an empty object
		this.app.use((req, _res, next) => {
			req.body ??= {};
			next();
		});
		this.app.use(cors(this.corsOptions));
		this.app.use(cookieParser(JWT_SECRET));
	}

	private async connect_mongo_db(): Promise<void> {
		if (process.env.NODE_ENV !== "test") {
			try {
				await mongoose.connect(process.env.DB_URL || "");

				console.log("Connected to MongoDB");
			} catch (error) {
				console.error("Error connecting to MongoDB: ", error);
			}
		}
	}

	async close_mongo_db(): Promise<void> {
		try {
			await mongoose.disconnect();
		} catch (error) {
			console.error("Error closing MongoDB connection: ", error);
		}
	}
}
