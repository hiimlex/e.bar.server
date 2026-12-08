import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import {
	Endpoints,
	TAttendance,
	TAttendanceStatus,
	TOrder,
	TPaymentMethod,
	TProduct,
	TTable,
	TWaiter,
} from "types";
import { TStore } from "@modules/stores";
import {
	create_mock_attendance,
	create_mock_product,
	create_mock_store,
	create_mock_table,
	create_mock_waiter,
	test_agent,
} from "mocks";

let test_server = test_agent;
let mongo_server: MongoMemoryServer;
// Access variables
let access_token: string;
let waiter_access_token: string;
let cookie = "";
// Mocks

let mock_store: TStore = create_mock_store();
// Created entities
let c_store: TStore;
let c_waiter: TWaiter;
let c_attendance: TAttendance;
let c_table: TTable;
let c_product: TProduct;
let c_order: TOrder;

beforeAll(async () => {
	if (mongoose.connection.readyState !== 0) {
		await mongoose.disconnect();
	}

	mongo_server = await MongoMemoryServer.create();
	const uri = mongo_server.getUri();
	await mongoose.connect(uri);
	// Create store
	c_store = (await test_server.post(Endpoints.StoreCreate).send(mock_store))
		.body;
	// Get store access token
	access_token = (
		await test_server.post(Endpoints.AuthLogin).send({
			email: mock_store.email,
			password: mock_store.password,
		})
	).body.access_token;
	// Create waiter
	const mock_waiter: Partial<TWaiter> = create_mock_waiter({
		store: c_store._id,
	});
	const { body: created_waiter } = await test_server
		.post(Endpoints.WaiterCreate)
		.set("Authorization", `Bearer ${access_token}`)
		.send(mock_waiter);

	c_waiter = created_waiter;
	// Get waiter access token
	const { body: waiter_login } = await test_server
		.post(Endpoints.AuthLogin)
		.send({
			email: mock_waiter.email,
			password: mock_waiter.password,
		});

	waiter_access_token = waiter_login.access_token;
	// Create attendance
	const { body: attendance } = await test_server
		.post(Endpoints.AttendanceCreate)
		.set("Authorization", `Bearer ${access_token}`)
		.send(
			create_mock_attendance({
				tables_count: 4,
				status: TAttendanceStatus.OPEN,
				store: c_store._id,
			})
		);

	c_attendance = attendance;

	// Validate attendance code
	const res = await test_server
		.post(Endpoints.AttendanceValidateCode.replace(":code", c_attendance.code))
		.set("Authorization", `Bearer ${waiter_access_token}`);

	cookie = res.headers["set-cookie"];
	// Create table, product and order
	c_table = (
		await test_server
			.post(Endpoints.TableCreate)
			.set("Authorization", `Bearer ${access_token}`)
			.send(create_mock_table({ store: c_store._id }))
	).body;

	c_product = (
		await test_server
			.post(Endpoints.ProductCreate)
			.set("Authorization", `Bearer ${access_token}`)
			.send(
				create_mock_product({
					store: c_store._id,
					stock: 100,
				})
			)
	).body;

	const { body: created_order_body } = await test_server
		.post(Endpoints.WaiterOrderCreate)
		.set("Authorization", `Bearer ${waiter_access_token}`)
		.set("Cookie", cookie)
		.send({
			table_id: c_table._id,
			customers: 4,
		});

	c_order = created_order_body;
});

// Opens an order on the shared table with two units of the shared product
const create_order_with_items = async (): Promise<TOrder> => {
	const { body: order } = await test_server
		.post(Endpoints.WaiterOrderCreate)
		.set("Authorization", `Bearer ${waiter_access_token}`)
		.set("Cookie", cookie)
		.send({
			table_id: c_table._id,
			customers: 4,
		});

	const { body: order_with_items } = await test_server
		.put(Endpoints.WaiterOrderAddItem.replace(":id", order._id))
		.set("Authorization", `Bearer ${waiter_access_token}`)
		.set("Cookie", cookie)
		.send({
			items: [
				{
					product_id: c_product._id,
					quantity: 2,
				},
			],
		});

	return order_with_items;
};

// Pays the whole order with a single payment item of the given method
const pay_order = (order: TOrder, method: TPaymentMethod) =>
	test_server
		.post(Endpoints.PaymentCreate)
		.set("Authorization", `Bearer ${waiter_access_token}`)
		.set("Cookie", cookie)
		.send({
			order_id: order._id,
			items: [
				{
					method,
					received_value: order.total,
				},
			],
		});

afterAll(async () => {
	const collections = mongoose.connection.collections;
	for (const key in collections) {
		const collection = collections[key];
		await collection.deleteMany({});
	}

	await mongoose.disconnect();
	await mongo_server.stop();
});

describe("GET /api/payments", () => {
	it("should return all payments from store", async () => {
		const { body, statusCode } = await test_server
			.get(Endpoints.PaymentList)
			.set("Authorization", `Bearer ${access_token}`);

		expect(body).toBeTruthy();
		expect(statusCode).toBe(200);
	});
});

describe("GET /api/payments/order/:order_id", () => {
	it("should get a payment by order", async () => {
		const order = await create_order_with_items();
		const { body: payment } = await pay_order(order, TPaymentMethod.Cash);

		const { body, statusCode } = await test_server
			.get(
				Endpoints.PaymentShowByOrder.replace(
					":order_id",
					order._id.toString()
				)
			)
			.set("Authorization", `Bearer ${access_token}`);

		expect(body).toBeTruthy();
		expect(body._id).toBe(payment._id);
		expect(statusCode).toBe(200);
	});
});

describe("POST /api/payments", () => {
	it("should create a cash payment for an order", async () => {
		const { body: updated_order } = await test_server
			.put(Endpoints.WaiterOrderAddItem.replace(":id", c_order._id.toString()))
			.set("Authorization", `Bearer ${waiter_access_token}`)
			.set("Cookie", cookie)
			.send({
				items: [
					{
						product_id: c_product._id,
						quantity: 2,
					},
				],
			});

		c_order = updated_order;

		const { body, statusCode } = await test_server
			.post(Endpoints.PaymentCreate)
			.set("Authorization", `Bearer ${waiter_access_token}`)
			.set("Cookie", cookie)
			.send({
				order_id: c_order._id,
				items: [
					{
						method: TPaymentMethod.Cash,
						received_value: c_order.total,
					},
				],
			});

		expect(body).toBeTruthy();
		expect(body.items).toHaveLength(1);
		expect(body.items[0].method).toBe(TPaymentMethod.Cash);
		expect(body.items[0].received_value).toBe(c_order.total);
		expect(body.amount).toBe(c_order.total);
		expect(body.remaining).toBe(0);
		expect(statusCode).toBe(201);
	});
});

describe("PUT /api/payments/:id", () => {
	it("should update a payment", async () => {
		const order = await create_order_with_items();
		const { body: payment } = await pay_order(order, TPaymentMethod.Cash);

		const { body, statusCode } = await test_server
			.put(Endpoints.PaymentUpdate.replace(":payment_id", payment._id))
			.set("Authorization", `Bearer ${waiter_access_token}`)
			.send({
				items: [
					{
						method: TPaymentMethod.Pix,
						pix_name: "João",
						received_value: order.total,
					},
				],
			});

		expect(body).toBeTruthy();
		expect(body.items).toHaveLength(1);
		expect(body.items[0].method).toBe(TPaymentMethod.Pix);
		expect(body.items[0].pix_name).toBe("João");
		expect(statusCode).toBe(200);
	});
});
