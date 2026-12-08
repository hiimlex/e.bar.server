import { SchemaOptions } from "mongoose";

export const timestamps = {
	createdAt: "created_at",
	updatedAt: "updated_at",
} as const;

export const allow_virtuals = {
	toJson: {
		virtuals: true,
	},
};
