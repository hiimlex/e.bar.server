import { get_bearer_token, handle_error } from "@utils";
import { compare } from "bcrypt";
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import {
	ATTENDANCE_COOKIE_NAME,
	IAttendanceDocument,
	IWaiterDocument,
	JWT_EXPIRES_IN,
	JWT_SECRET,
	TAttendanceStatus,
	TWaiter,
} from "types";
import {
	AttendancesModel,
	IStoreDocument,
	StoresModel,
	WaitersModel,
} from "..";
import { HttpException } from "../../core";
import {
	assert_waiter_enabled,
	read_signed_id,
	resolve_principal,
	verify_access_token,
} from "./auth.tokens";

// The attendance a waiter works on must be OPEN, belong to the waiter's store and list the waiter.
function is_usable_attendance(
	attendance: IAttendanceDocument,
	waiter: IWaiterDocument
): boolean {
	return (
		attendance.status === TAttendanceStatus.OPEN &&
		attendance.store.equals(waiter.store) &&
		attendance.working_at.some((id) => id.equals(waiter._id))
	);
}

// The attendance named by the signed attendance cookie, when the cookie is present and valid.
async function find_attendance_from_cookie(
	req: Request
): Promise<IAttendanceDocument | null> {
	const attendance_id = read_signed_id(
		req.signedCookies?.[ATTENDANCE_COOKIE_NAME]
	);

	if (!attendance_id) {
		return null;
	}

	return AttendancesModel.findById(attendance_id);
}

class AuthRepository {
	async login(req: Request, res: Response): Promise<Response<void>> {
		try {
			const { email, password } = req.body;

			if (!email || !password) {
				throw new HttpException(400, "USER_NOT_FOUND");
			}

			const store_admin = await StoresModel.findOne({ email });
			const waiter = await WaitersModel.findOne({
				email,
			});

			if (!store_admin && !waiter) {
				throw new HttpException(400, "USER_NOT_FOUND");
			}

			const is_store = !!store_admin;
			const ref: IStoreDocument | IWaiterDocument | null =
				store_admin || waiter || null;

			if (!ref) {
				throw new HttpException(400, "USER_NOT_FOUND");
			}

			const is_valid = await compare(password, ref.password);

			if (!is_valid) {
				throw new HttpException(400, "INVALID_PASSWORD");
			}

			if (!is_store && waiter) {
				assert_waiter_enabled(waiter);
			}

			const access_token = jwt.sign({ id: ref._id }, JWT_SECRET, {
				expiresIn: JWT_EXPIRES_IN,
			});

			return res.status(200).json({ access_token, is_store });
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async is_authenticated(
		req: Request,
		res: Response,
		next: NextFunction
	): Promise<Response | void> {
		try {
			const { store, waiter } = await resolve_principal(get_bearer_token(req));

			if (store) {
				res.locals.store = store;
			}

			if (waiter) {
				res.locals.waiter = waiter;
			}

			next();
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async me(req: Request, res: Response): Promise<Response<void>> {
		try {
			const { store, waiter } = await resolve_principal(get_bearer_token(req));

			return res.status(200).json({ store, waiter, is_store: !!store });
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async is_store(req: Request, res: Response, next: NextFunction) {
		try {
			const store_id = verify_access_token(get_bearer_token(req));

			const store = await StoresModel.findById(store_id);

			if (!store) {
				throw new HttpException(400, "STORE_NOT_FOUND");
			}

			res.locals.store = store;

			next();
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async is_waiter(req: Request, res: Response, next: NextFunction) {
		try {
			const waiter_id = verify_access_token(get_bearer_token(req));

			const waiter = await WaitersModel.findById(waiter_id);

			if (!waiter) {
				throw new HttpException(400, "WAITER_NOT_FOUND");
			}

			assert_waiter_enabled(waiter);

			res.locals.waiter = waiter;

			next();
		} catch (error) {
			return handle_error(res, error);
		}
	}

	// Cookies are optional: browsers that block third-party cookies never send the attendance
	// cookie, so the store's OPEN attendance the waiter checked in to is used instead.
	async is_on_attendance(req: Request, res: Response, next: NextFunction) {
		try {
			const waiter: IWaiterDocument = res.locals.waiter;

			let attendance = await find_attendance_from_cookie(req);

			if (!attendance || !is_usable_attendance(attendance, waiter)) {
				attendance = await AttendancesModel.findOne({
					store: waiter.store,
					status: TAttendanceStatus.OPEN,
					working_at: waiter._id,
				});
			}

			if (!attendance || !is_usable_attendance(attendance, waiter)) {
				throw new HttpException(403, "FORBIDDEN");
			}

			res.locals.attendance = attendance;

			next();
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async get_store_by_token(
		req: Request,
		res: Response
	): Promise<Response<any>> {
		try {
			const store: IStoreDocument = res.locals.store;

			return res.status(200).json(store);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async get_waiter_by_token(
		req: Request,
		res: Response
	): Promise<Response<TWaiter>> {
		try {
			const waiter: IWaiterDocument = res.locals.waiter;

			return res.status(200).json(waiter);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async validate_attendance_code(
		req: Request,
		res: Response
	): Promise<Response<void>> {
		try {
			const attendance: any = res.locals.attendance;

			return res.status(200).json(attendance);
		} catch (error) {
			return handle_error(res, error);
		}
	}
}

const AuthRepositoryImpl = new AuthRepository();

export { AuthRepositoryImpl };
