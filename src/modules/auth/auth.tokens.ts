import { HttpException } from "@core/server/http_exception";
import { StoresModel, IStoreDocument } from "@modules/stores/stores.model";
import { WaitersModel } from "@modules/waiters/waiters.schema";
import jwt from "jsonwebtoken";
import { isObjectIdOrHexString } from "mongoose";
import { IWaiterDocument, JWT_SECRET } from "types";

export interface IPrincipal {
	store: IStoreDocument | null;
	waiter: IWaiterDocument | null;
}

// Verifies the signature and expiry of a JWT signed by this API and returns its `id` claim,
// or null when the token is missing, forged, expired or carries no valid id.
export function read_signed_id(token: unknown): string | null {
	if (!token || typeof token !== "string") {
		return null;
	}

	try {
		const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });

		if (typeof payload === "string" || !isObjectIdOrHexString(payload.id)) {
			return null;
		}

		return String(payload.id);
	} catch {
		return null;
	}
}

// Same as read_signed_id, but answers 401 UNAUTHORIZED instead of returning null.
export function verify_access_token(token: unknown): string {
	const id = read_signed_id(token);

	if (!id) {
		throw new HttpException(401, "UNAUTHORIZED");
	}

	return id;
}

// Loads the store or the waiter a valid access token belongs to.
// 401 when the token is invalid or its owner no longer exists, 403 for a disabled waiter.
export async function resolve_principal(token: unknown): Promise<IPrincipal> {
	const id = verify_access_token(token);

	const store = await StoresModel.findById(id);

	if (store) {
		return { store, waiter: null };
	}

	const waiter = await WaitersModel.findById(id);

	if (!waiter) {
		throw new HttpException(401, "UNAUTHORIZED");
	}

	assert_waiter_enabled(waiter);

	return { store: null, waiter };
}

export function assert_waiter_enabled(waiter: IWaiterDocument): void {
	if (waiter.enabled === false) {
		throw new HttpException(403, "WAITER_DISABLED");
	}
}
