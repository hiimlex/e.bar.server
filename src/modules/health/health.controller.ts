import { BaseController } from "@core/base_controller";
import { Request, Response } from "express";
import mongoose from "mongoose";
import { Endpoints } from "types";

export class HealthController extends BaseController {
	constructor() {
		super();
	}

	define_routes(): void {
		this.router.get(Endpoints.Health, (_req: Request, res: Response) => {
			const db =
				mongoose.connection.readyState === mongoose.ConnectionStates.connected
					? "connected"
					: "disconnected";

			return res.status(200).json({ status: "ok", db });
		});
	}
}
