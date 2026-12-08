export const DEFAULT_FRONTEND_URL = "http://localhost:3001";

const escape_regexp = (value: string) =>
	value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

// Turns FRONTEND_URL (a comma-separated list where an entry may hold `*` as a wildcard, e.g.
// `https://*.vercel.app`) into the patterns that browser origins are matched against.
export function parse_allowed_origins(
	value: string | undefined = process.env.FRONTEND_URL
): RegExp[] {
	const list = value && value.trim() ? value : DEFAULT_FRONTEND_URL;

	return list
		.split(",")
		.map((entry) => entry.trim().replace(/\/+$/, ""))
		.filter(Boolean)
		.map(
			(entry) =>
				new RegExp(`^${entry.split("*").map(escape_regexp).join(".*")}$`, "i")
		);
}

export function is_origin_allowed(
	origin: string | undefined,
	patterns: RegExp[]
): boolean {
	if (!origin) {
		return false;
	}

	return patterns.some((pattern) => pattern.test(origin));
}
