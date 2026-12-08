import { AttendancesModel } from "@modules/attendances/attendances.schema";
import { Types } from "mongoose";
import { IAttendanceDocument, TAttendanceStatus } from "types";
import { TablesModel } from "./tables.schema";

export function count_enabled_tables(store_id: Types.ObjectId): Promise<number> {
	return TablesModel.countDocuments({ store: store_id, enabled: true });
}

// Keeps the store's OPEN attendance `tables_count` equal to the number of enabled tables.
// Returns the attendance when its count changed, null otherwise.
export async function sync_open_attendance_tables_count(
	store_id: Types.ObjectId
): Promise<IAttendanceDocument | null> {
	const attendance = await AttendancesModel.findOne({
		store: store_id,
		status: TAttendanceStatus.OPEN,
	});

	if (!attendance) {
		return null;
	}

	const enabled_tables = await count_enabled_tables(store_id);

	if (attendance.tables_count === enabled_tables) {
		return null;
	}

	attendance.tables_count = enabled_tables;
	await attendance.save();

	return attendance;
}

// Enables the `count` lowest-numbered tables of the store, creating the missing ones after the
// highest number, and disables the others (a table in use is never disabled).
export async function enable_tables_for_count(
	store_id: Types.ObjectId,
	count: number
): Promise<void> {
	const wanted = Math.max(0, Math.floor(count || 0));
	const tables = await TablesModel.find({ store: store_id }).sort({ number: 1 });

	const to_enable = tables.slice(0, wanted).map((table) => table._id);
	const to_disable = tables
		.slice(wanted)
		.filter((table) => !table.in_use)
		.map((table) => table._id);

	if (to_enable.length > 0) {
		await TablesModel.updateMany({ _id: { $in: to_enable } }, { enabled: true });
	}

	if (to_disable.length > 0) {
		await TablesModel.updateMany({ _id: { $in: to_disable } }, { enabled: false });
	}

	let last_number = tables.length > 0 ? tables[tables.length - 1].number : 0;

	for (let i = tables.length; i < wanted; i++) {
		last_number += 1;

		await TablesModel.create({
			store: store_id,
			number: last_number,
			enabled: true,
		});
	}
}
