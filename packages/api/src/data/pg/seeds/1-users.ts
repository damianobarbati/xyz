import { randomInt } from "node:crypto";
import { faker } from "@faker-js/faker";
import type { UserRowInsert } from "types/User.ts";
import AuthService from "#api/auth/AuthService.ts";
import UserRepository from "#api/user/UserRepository.ts";

export async function seed(): Promise<void> {
  const profiles: Pick<UserRowInsert, "email" | "name">[] = [
    {
      email: "john.doe@gmail.com",
      name: "John Doe",
    },
    {
      email: "jane.dane@gmail.com",
      name: "Jane Dane",
    },
  ];

  for (let index = 0; index < 10; index++) {
    profiles.push({
      email: `${randomInt(36 ** 5)
        .toString(36)
        .padStart(5, "0")}@test.com`,
      name: faker.person.fullName(),
    });
  }

  const users: UserRowInsert[] = [];

  for (const profile of profiles) {
    const password_hash = await AuthService.hashPassword({ password: profile.email });

    users.push({ ...profile, password_hash });
  }

  await UserRepository.create(users);
}
