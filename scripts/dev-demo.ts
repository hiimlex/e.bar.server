/**
 * Local demo server: the API on an in-memory MongoDB, seeded through the API itself with a
 * store, two waiters, categories, products, tables and an open attendance. Nothing is
 * persisted and no real database is touched (.env / .dev.env are not used for the database).
 *
 *   npm run dev:demo          (PORT defaults to 3000)
 */
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

const DEMO_PASSWORD = "demo1234";

const STORE = {
	name: "Toca do Vale",
	bio: "Restaurante francês, massas e pizzas.",
	phone: 85999990000,
	email: "demo@ebar.local",
	password: DEMO_PASSWORD,
	address: {
		cep: 60000000,
		street: "Rua das Flores",
		number: 100,
		complement: "Loja 1",
		neighborhood: "Centro",
		city: "Fortaleza",
		state: "CE",
	},
};

const WAITERS = [
	{ name: "Ana Souza", email: "ana@ebar.local", phone: 85999990001 },
	{ name: "Bruno Lima", email: "bruno@ebar.local", phone: 85999990002 },
];

const MENU: Record<string, { name: string; price: number; stock: number }[]> = {
	Cervejas: [
		{ name: "Cerveja Skol 600ml", price: 12, stock: 48 },
		{ name: "Cerveja Heineken Long Neck", price: 11, stock: 36 },
		{ name: "Chope Pilsen 300ml", price: 9.5, stock: 80 },
	],
	Refrigerantes: [
		{ name: "Guaraná Lata", price: 6, stock: 40 },
		{ name: "Coca-Cola Lata", price: 6.5, stock: 40 },
		{ name: "Água Mineral 500ml", price: 4, stock: 60 },
	],
	Petiscos: [
		{ name: "Batata Frita", price: 29.9, stock: 20 },
		{ name: "Espetinho de Carne", price: 8, stock: 50 },
		{ name: "Isca de Peixe", price: 42, stock: 15 },
		{ name: "Pastel de Queijo (6 un.)", price: 24, stock: 25 },
	],
};

const TABLES_COUNT = 6;

type Json = Record<string, unknown>;

async function call<T = Json>(
	api: string,
	method: string,
	path: string,
	body?: unknown,
	token?: string
): Promise<T> {
	const response = await fetch(api + path, {
		method,
		headers: {
			"content-type": "application/json",
			...(token ? { authorization: `Bearer ${token}` } : {}),
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await response.text();

	if (!response.ok) {
		throw new Error(`${method} ${path} -> ${response.status} ${text}`);
	}

	return (text ? JSON.parse(text) : null) as T;
}

async function wait_for_api(api: string, timeout_ms = 60_000): Promise<void> {
	const deadline = Date.now() + timeout_ms;

	while (Date.now() < deadline) {
		try {
			// Any answer below 500 means the server is listening (the route may not exist).
			const response = await fetch(`${api}/api/health`);
			if (response.status < 500 && mongoose.connection.readyState === 1) {
				return;
			}
		} catch {
			// not listening yet
		}
		await new Promise((resolve) => setTimeout(resolve, 300));
	}

	throw new Error(`a API não respondeu em ${api}`);
}

async function seed(api: string): Promise<{ code: string }> {
	await call(api, "POST", "/api/stores", STORE);
	const { access_token: token } = await call<{ access_token: string }>(
		api,
		"POST",
		"/api/auth/login",
		{ email: STORE.email, password: DEMO_PASSWORD }
	);

	for (const waiter of WAITERS) {
		await call(api, "POST", "/api/waiters", { ...waiter, password: DEMO_PASSWORD }, token);
	}

	for (const [category_name, products] of Object.entries(MENU)) {
		const category = await call<{ _id: string }>(
			api,
			"POST",
			"/api/categories",
			{ name: category_name },
			token
		);

		for (const product of products) {
			await call(api, "POST", "/api/products", { ...product, category: category._id }, token);
		}
	}

	const attendance = await call<{ code: string }>(
		api,
		"POST",
		"/api/attendances",
		{ tables_count: TABLES_COUNT },
		token
	);

	return { code: attendance.code };
}

async function main(): Promise<void> {
	if (process.env.NODE_ENV === "production") {
		console.error("dev:demo não roda com NODE_ENV=production.");
		process.exit(1);
	}

	const port = Number(process.env.PORT || 3000);
	const mongo = await MongoMemoryServer.create();

	const stop = async (code = 0) => {
		await mongoose.disconnect().catch(() => undefined);
		await mongo.stop().catch(() => undefined);
		process.exit(code);
	};
	process.on("SIGINT", () => void stop());
	process.on("SIGTERM", () => void stop());

	// The app reads these when it is imported, so they are set first.
	process.env.DB_URL = mongo.getUri("ebar-demo");
	process.env.PORT = String(port);
	process.env.FRONTEND_URL ??= "http://localhost:3001";

	await import("../src/app");

	const api = `http://localhost:${port}`;

	try {
		await wait_for_api(api);
		const { code } = await seed(api);
		const line = "-".repeat(56);

		console.log(
			[
				"",
				line,
				"Demo do e.bar pronta (dados em memória, somem ao parar)",
				`  API           ${api}`,
				`  Admin         ${STORE.email} / ${DEMO_PASSWORD}`,
				`  Garçons       ${WAITERS.map((w) => w.email).join(", ")} / ${DEMO_PASSWORD}`,
				`  Atendimento   código ${code} (${TABLES_COUNT} mesas)`,
				line,
				"",
			].join("\n")
		);
	} catch (error) {
		console.error("Não consegui preparar os dados da demo:", error);
		await stop(1);
	}
}

void main();
