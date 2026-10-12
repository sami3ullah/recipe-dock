import { faker } from "@faker-js/faker";
import { db } from "./db.js";
import { usersTable } from "./schema.js";

const MAX_ROWS = 10;
const users: Array<typeof usersTable.$inferInsert> = [];

async function insertFakeDataIntoDb() {
  for (let i = 0; i < MAX_ROWS; i++) {
    const fakerPerson = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      passwordHash: "hello_world123",
      email: faker.internet.email(),
      dateOfBirth: faker.date.birthdate().toISOString().slice(0, 10),
    };

    users.push(fakerPerson);
  }

  // delete any data that there is before this insertion
  await db.delete(usersTable);

  // insert into the table
  await db.insert(usersTable).values(users);
}

await insertFakeDataIntoDb();
