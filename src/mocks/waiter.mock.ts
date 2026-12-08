import { faker } from "@faker-js/faker";
import { TWaiter } from "types";

export const create_mock_waiter: (
	opt?: Partial<TWaiter>
) => Partial<Omit<TWaiter, "_id">> = (opt) => ({
	name: faker.person.fullName(),
	email: faker.internet.email(),
	phone: +faker.string.numeric({ length: 11, allowLeadingZeros: false }),
	password: faker.internet.password(),
	...opt,
});
