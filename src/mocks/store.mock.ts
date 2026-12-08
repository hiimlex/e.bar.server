import { TStore } from "@modules/stores";
import { Types } from "mongoose";
import { faker } from "@faker-js/faker";

export const create_mock_store: () => TStore = () => ({
	name: faker.person.fullName(),
	email: faker.internet.email(),
	phone: +faker.string.numeric({ length: 11, allowLeadingZeros: false }),
	bio: faker.lorem.paragraph(),
	password: "Store Password",
	address: {
		cep: 12345678,
		street: "Store Street",
		number: 123,
		complement: "Store Complement",
		neighborhood: "Store Neighborhood",
		city: "Store City",
		state: "Store State",
	},
	// avatar: "Store Avatar",
	enabled: false,
	created_at: new Date(),
	updated_at: new Date(),
	_id: new Types.ObjectId(),
});
