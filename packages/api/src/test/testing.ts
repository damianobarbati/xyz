import { randomInt } from "node:crypto";
import AuthService from "#api/auth/AuthService.ts";
import { createAuthCrypto } from "#api/auth/authCrypto.ts";
import { database } from "#api/data/pg/client.ts";
import { redis } from "#api/data/redis/client.ts";
import { ENV } from "#api/env.ts";
import UserRepository from "#api/user/UserRepository.ts";

export { startServer } from "#api/index.ts";

const testCrypto = createAuthCrypto({ secret: ENV.AUTH_SECRET });

type RemoveUsersInput = { emails: Iterable<string> };

export const removeTestUsers = async ({ emails }: RemoveUsersInput) => {
  for (const email of emails) {
    const user = await UserRepository.findBy({ email });
    if (user) await UserRepository.remove(user.id);
  }
};

export const closeTestResources = async () => {
  try {
    await database.destroy();
  } finally {
    redis.disconnect();
  }
};

export const checkTestDatabase = async () => {
  await UserRepository.getem({ limit: 1 });
};

export const randomTestEmail = (): string => {
  const value = randomInt(36 ** 5);
  const localPart = value.toString(36).padStart(5, "0");
  const email = `${localPart}@test.com`;
  return email;
};

export const registrationCode = ({ email, password }: { email: string; password: string }) => {
  const code = testCrypto.issueCode({ input: { scope: "register", email, password } });
  return code;
};

export const registerTestUser = async ({
  email,
  name,
  password,
}: {
  email: string;
  name: string;
  password: string;
}) => {
  const code = registrationCode({ email, password });
  const result = await AuthService.register({ email, name, password, code });
  return result;
};

export const enableTestTwoFactor = async ({ email }: { email: string }) => {
  await UserRepository.updateBy({ has_2fa: true }, { email });
};
