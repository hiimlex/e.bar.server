import { UploadApiOptions, v2 as cloudinary } from "cloudinary";
import { Request } from "express";
import { StorageEngine } from "multer";

type THandleFileCallback = (
	error?: any,
	info?: Partial<Express.Multer.File>
) => void;

// Multer storage engine that streams each incoming file straight to Cloudinary.
// The stored file exposes the secure URL as `path` and the public id as `filename`.
export class CloudinaryStorage implements StorageEngine {
	upload_options: UploadApiOptions;

	constructor(upload_options: UploadApiOptions = {}) {
		this.upload_options = upload_options;
	}

	_handleFile(
		req: Request,
		file: Express.Multer.File,
		callback: THandleFileCallback
	): void {
		try {
			const upload_stream = cloudinary.uploader.upload_stream(
				this.upload_options,
				(error, result) => {
					if (error || !result) {
						return callback(
							error || new Error("Empty response from Cloudinary")
						);
					}

					callback(undefined, {
						path: result.secure_url,
						size: result.bytes,
						filename: result.public_id,
					});
				}
			);

			file.stream.pipe(upload_stream);
		} catch (error) {
			// The SDK throws synchronously when the account is not configured
			callback(error);
		}
	}

	_removeFile(
		req: Request,
		file: Express.Multer.File,
		callback: (error: Error | null) => void
	): void {
		cloudinary.uploader.destroy(file.filename, { invalidate: true }, callback);
	}
}
