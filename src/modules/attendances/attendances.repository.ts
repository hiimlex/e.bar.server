import { HttpException } from "@core/server";
import { IStoreDocument } from "@modules/stores";
import { generate_random_code } from "@utils/generate_random_code";
import { handle_error } from "@utils/handle_error";
import { Request, Response } from "express";
import { sign } from "jsonwebtoken";
import {
	ATTENDANCE_COOKIE_NAME,
	COOKIE_MAX_AGE,
	IListAttendancesFilters,
	IPaginationResponse,
	IResponseLocals,
	IWaiterDocument,
	JWT_EXPIRES_IN,
	JWT_SECRET,
	TAttendance,
	TAttendanceStatus,
} from "types";
import { AttendancesModel } from "./attendances.schema";
import { QueryFilter } from "mongoose";
import { TablesModel } from "@modules/tables/tables.schema";
import {
	enable_tables_for_count,
	sync_open_attendance_tables_count,
} from "@modules/tables/tables.sync";

class AttendanceRepository {
	async list(
		req: Request<any, any, any, IListAttendancesFilters>,
		res: Response<IPaginationResponse<TAttendance>, IResponseLocals>
	): Promise<Response<IPaginationResponse<TAttendance>>> {
		try {
			const { status, sort, sort_by } = req.query;

			const store: IStoreDocument = res.locals.store;
			const query: QueryFilter<TAttendance> = {
				store: store._id,
			};

			let sort_config = null;
			if (sort && sort_by) {
				sort_config = {
					[sort_by]: sort,
				};
			}

			if (status) {
				query.status = status;
			}

			const attendances = await AttendancesModel.find(query, null, {
				sort: sort_config,
			})
				.sort({ created_at: -1 })
				.collation({ locale: "en" });

			return res.status(200).json({ content: attendances });
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async list_by_id(
		req: Request,
		res: Response
	): Promise<Response<TAttendance>> {
		try {
			const store: IStoreDocument = res.locals.store;

			const id = req.params.id;

			const attendance = await AttendancesModel.findOne({
				_id: id,
				store: store._id,
			});

			if (!attendance) {
				throw new HttpException(404, "ATTENDANCE_NOT_FOUND");
			}

			return res.status(200).json(attendance);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async get_by_code(
		req: Request,
		res: Response<TAttendance, IResponseLocals>
	): Promise<Response<TAttendance>> {
		try {
			const waiter = res.locals.waiter;

			const code = req.params.code;

			if (!code) {
				throw new HttpException(400, "CODE_NOT_PROVIDED");
			}

			const attendance = await AttendancesModel.findOne({
				code,
			});

			if (!attendance) {
				throw new HttpException(404, "ATTENDANCE_NOT_FOUND");
			}

			if (!attendance.store.equals(waiter.store)) {
				throw new HttpException(403, "FORBIDDEN");
			}

			return res.status(200).json(attendance);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async create(req: Request, res: Response): Promise<Response<TAttendance>> {
		try {
			const store: IStoreDocument = res.locals.store;

			const has_active_attendance = await store.has_active_attendance();

			if (has_active_attendance) {
				throw new HttpException(400, "STORE_ALREADY_HAS_AN_ACTIVE_ATTENDANCE");
			}

			// Only the number of tables comes from the client
			const attendance = await AttendancesModel.create({
				store: store._id,
				code: generate_random_code(),
				tables_count: req.body.tables_count,
			});

			await enable_tables_for_count(store._id, attendance.tables_count);
			await sync_open_attendance_tables_count(store._id);

			const created_attendance =
				(await AttendancesModel.findById(attendance._id)) || attendance;

			return res.status(201).json(created_attendance);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async update(req: Request, res: Response): Promise<Response<TAttendance>> {
		try {
			const store: IStoreDocument = res.locals.store;

			const id = req.params.id;

			// The attendance stays in the store it was created for
			const { _id, store: _store, ...payload } = req.body;

			const attendance = await AttendancesModel.findOneAndUpdate(
				{
					_id: id,
					store: store._id,
				},
				payload,
				{ returnDocument: "after" }
			);

			if (!attendance) {
				throw new HttpException(404, "ATTENDANCE_NOT_FOUND");
			}

			return res.status(201).json(attendance);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async validate_attendance_code(
		req: Request,
		res: Response
	): Promise<Response<TAttendance>> {
		try {
			const code = req.params.code;

			if (!code) {
				throw new HttpException(400, "CODE_NOT_PROVIDED");
			}

			const waiter: IWaiterDocument = res.locals.waiter;

			const attendance = await AttendancesModel.findOne({
				code,
				store: waiter.store,
			});

			if (!attendance) {
				throw new HttpException(404, "ATTENDANCE_NOT_FOUND");
			}

			if (
				attendance.status === TAttendanceStatus.CLOSED ||
				!attendance.is_active
			) {
				throw new HttpException(400, "ATTENDANCE_IS_CLOSED");
			}

			const waiter_has_already_validated_code = attendance.working_at.some(
				(el) => el.equals(waiter._id)
			);

			if (!waiter_has_already_validated_code) {
				await attendance.updateOne({
					$push: {
						working_at: waiter._id,
					},
				});
			}

			const attendance_id_hash = sign(
				{ id: attendance._id.toString() },
				JWT_SECRET,
				{
					expiresIn: JWT_EXPIRES_IN,
				}
			);

			const updated_attendance = await AttendancesModel.findOne({
				_id: attendance._id,
				code,
				store: waiter.store,
			});

			return res
				.status(200)
				.cookie(ATTENDANCE_COOKIE_NAME, attendance_id_hash, {
					httpOnly: true,
					signed: true,
					maxAge: COOKIE_MAX_AGE,
					secure: true,
					sameSite: "none",
					// domain: process.env.FRONTEND_URL || "http://localhost:3001",
				})
				.json(updated_attendance);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async close(req: Request, res: Response): Promise<Response<TAttendance>> {
		try {
			const store: IStoreDocument = res.locals.store;

			const id = req.params.id;

			const attendance = await AttendancesModel.findOneAndUpdate(
				{
					_id: id,
					store: store._id,
				},
				{
					status: TAttendanceStatus.CLOSED,
					closed_at: new Date(),
				},
				{ returnDocument: "after" }
			);

			if (!attendance) {
				throw new HttpException(404, "ATTENDANCE_NOT_FOUND");
			}

			await TablesModel.updateMany(
				{
					store: store._id,
					number: { $lte: attendance.tables_count + 1 },
					in_use: false,
					in_use_by: null,
					in_use_with: null,
				},
				{ enabled: false }
			);

			return res.status(204).json();
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async add_table(req: Request, res: Response): Promise<Response<TAttendance>> {
		try {
			const store: IStoreDocument = res.locals.store;

			const id = req.params.id;

			const attendance = await AttendancesModel.findOne({
				_id: id,
				store: store._id,
			});

			const has_active_attendance = await store.has_active_attendance();

			if (!has_active_attendance) {
				throw new HttpException(400, "STORE_HAS_NO_ACTIVE_ATTENDANCE");
			}

			if (!attendance) {
				throw new HttpException(404, "ATTENDANCE_NOT_FOUND");
			}

			if (attendance.status !== TAttendanceStatus.OPEN) {
				throw new HttpException(400, "ATTENDANCE_IS_CLOSED");
			}

			// Enable the lowest-numbered disabled table, or create one after the highest number
			const disabled_table = await TablesModel.findOne({
				store: store._id,
				enabled: false,
			}).sort({ number: 1 });

			if (disabled_table) {
				disabled_table.enabled = true;
				await disabled_table.save();
			} else {
				const last_table_number = await TablesModel.find_last_number(store._id);

				await TablesModel.create({
					store: store._id,
					number: last_table_number + 1,
					enabled: true,
				});
			}

			await sync_open_attendance_tables_count(store._id);

			const updated_attendance = await AttendancesModel.findOne({
				_id: id,
				store: store._id,
			});

			return res.status(200).json(updated_attendance);
		} catch (error) {
			return handle_error(res, error);
		}
	}
}

const AttendanceRepositoryImpl = new AttendanceRepository();

export { AttendanceRepositoryImpl };
