import { afterAll, afterEach, beforeEach, spyOn } from "bun:test";
import type { Knex } from "knex";
import AuthRepository from "#api/auth/AuthRepository.ts";
import { redis } from "#api/data/redis/client.ts";
import { closeTestResources } from "#api/test/testing.ts";
import UserRepository from "#api/user/UserRepository.ts";

const log = spyOn(console, "log").mockImplementation(() => undefined);
const error = spyOn(console, "error").mockImplementation(() => undefined);

const database = UserRepository.configuration.database;
let transaction: Knex.Transaction | undefined;
const quotaKeys = new Set<string>();
const increment = AuthRepository.increment;

const quota = spyOn(AuthRepository, "increment").mockImplementation(async (input) => {
  quotaKeys.add(input.key);

  const result = await increment(input);
  return result;
});

beforeEach(async () => {
  transaction = await database.transaction();
  UserRepository.configuration.database = transaction;
});

afterEach(async () => {
  const activeTransaction = transaction;

  try {
    if (activeTransaction) await activeTransaction.rollback();
  } finally {
    UserRepository.configuration.database = database;
    transaction = undefined;

    if (quotaKeys.size) await redis.del(...quotaKeys);

    quotaKeys.clear();
  }
});

afterAll(async () => {
  try {
    quota.mockRestore();
    await closeTestResources();
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
});
