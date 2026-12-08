import { HttpException } from "@core/server";
import { IStoreDocument } from "@modules/stores";
import { handle_error } from "@utils/handle_error";
import { Request, Response } from "express";
import { QueryFilter } from "mongoose";
import { IListTablesFilters, IWaiterDocument, TTable } from "types";
import { parse_boolean } from "@utils/parse_boolean";
import { TablesModel } from "./tables.schema";
import { sync_open_attendance_tables_count } from "./tables.sync";

class TablesRepository {
	async list(
		req: Request<any, any, any, IListTablesFilters>,
		res: Response
	): Promise<Response<any>> {
		try {
			const { sort, sort_by, limit, is_enabled } = req.query;

			const store: IStoreDocument = res.locals.store;

			const query: QueryFilter<TTable> = {
				store: store._id,
			};

			let sort_config = null;
			if (sort && sort_by) {
				sort_config = {
					[sort_by]: sort,
				};
			}

			if (is_enabled !== null && is_enabled !== undefined) {
				query.enabled = is_enabled;
			}

			const tables = await TablesModel.find(query, null, {
				sort: sort_config,
			}).limit(+(limit || 0));

			for (const table of tables) {
				await table.populate_all();
			}

			return res.status(200).json({ content: tables });
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async list_to_waiter(
		req: Request<any, any, any, IListTablesFilters>,
		res: Response
	): Promise<Response<any>> {
		try {
			const { sort, limit } = req.query;

			const waiter: IWaiterDocument = res.locals.waiter;

			// Always the waiter's own store: a `store_id` query is ignored
			const query: QueryFilter<TTable> = {
				store: waiter.store,
			};

			const is_enabled = parse_boolean(req.query.is_enabled);
			if (is_enabled !== undefined) {
				query.enabled = is_enabled;
			}

			const in_use = parse_boolean(req.query.in_use);
			if (in_use !== undefined) {
				query.in_use = in_use;
			}

			const tables = await TablesModel.find(query, null, {
				sort: { number: sort === "desc" ? -1 : 1 },
			}).limit(+(limit || 0));

			for (const table of tables) {
				await table.populate_all();
			}

			return res.status(200).json({ content: tables });
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async create(req: Request, res: Response): Promise<Response<any>> {
		try {
			const store: IStoreDocument = res.locals.store;
			const enabled = parse_boolean(req.body.enabled);

			const last_number = await TablesModel.find_last_number(store._id);

			const table = await TablesModel.create({
				number: last_number + 1,
				store: store._id,
				...(enabled !== undefined && { enabled }),
			});

			await sync_open_attendance_tables_count(store._id);

			await table.populate_all();

			return res.status(201).json(table);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async update(req: Request, res: Response): Promise<Response<any>> {
		try {
			const store: IStoreDocument = res.locals.store;
			const id = req.params.id;
			const enabled = parse_boolean(req.body.enabled);

			const table = await TablesModel.findOne({
				_id: id,
				store: store._id,
			});

			if (!table) {
				throw new HttpException(400, "TABLE_NOT_FOUND");
			}

			if (enabled === false && table.in_use) {
				throw new HttpException(400, "TABLE_IN_USE");
			}

			if (enabled !== undefined && enabled !== table.enabled) {
				table.enabled = enabled;
				await table.save();

				await sync_open_attendance_tables_count(store._id);
			}

			await table.populate_all();

			return res.status(201).json(table);
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async delete(req: Request, res: Response): Promise<Response<any>> {
		try {
			const store: IStoreDocument = res.locals.store;
			const id = req.params.id;

			const table = await TablesModel.findOne({
				_id: id,
				store: store._id,
			});

			if (!table) {
				throw new HttpException(400, "TABLE_NOT_FOUND");
			}

			if (table.in_use) {
				throw new HttpException(400, "TABLE_IN_USE");
			}

			await table.deleteOne();

			await sync_open_attendance_tables_count(store._id);

			return res.status(204).json({});
		} catch (error) {
			return handle_error(res, error);
		}
	}

	async set_in_use(req: Request, res: Response): Promise<Response<any>> {
		try {
			return res.status(200).json({});
		} catch (error) {
			return handle_error(res, error);
		}
	}
}

const TablesRepositoryImpl = new TablesRepository();

export { TablesRepositoryImpl };
