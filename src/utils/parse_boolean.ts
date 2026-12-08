// Reads a boolean sent as JSON or as a query string ("true" / "false").
// Anything else is undefined, so the caller can tell "not sent" from false.
export function parse_boolean(value: unknown): boolean | undefined {
	if (value === true || value === "true") {
		return true;
	}

	if (value === false || value === "false") {
		return false;
	}

	return undefined;
}
