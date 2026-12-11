import { afterAll, beforeAll, it } from "bun:test";
import assert from "node:assert/strict";
import { closeTestResources, randomTestEmail, registrationCode, removeTestUsers } from "api/test/testing.ts";
import autocannon from "autocannon";
import { ENV } from "../env.ts";
import { loadTestConfig } from "./config.ts";

const budget = loadTestConfig.register;

const emails = new Set<string>();

beforeAll(async () => {
  const health = await fetch(`${ENV.API_URL}/health`);

  assert.deepEqual(health.status, 200);
});

afterAll(async () => {
  try {
    await removeTestUsers({ emails });
  } finally {
    await closeTestResources();
  }
});

it(`POST ${budget.endpoint} sustains at least ${budget.minRequestsPerSecond} RPS with p99 <= ${budget.maxP99Ms} ms across 100 connections, no errors or timeouts, and only HTTP 200 responses`, async () => {
  const result = await autocannon({
    url: `${ENV.API_URL}${budget.endpoint}`,
    method: "POST",
    headers: { "content-type": "application/json" },
    overallRate: budget.minRequestsPerSecond,
    duration: 10,
    connections: 100,
    pipelining: 1,
    ignoreCoordinatedOmission: true,
    requests: [
      {
        setupRequest: (request) => {
          const email = randomTestEmail();

          emails.add(email);

          const password = "test-password";
          const code = registrationCode({ email, password });

          request.body = JSON.stringify({ name: "Load User", email, password, code });
          return request;
        },
      },
    ],
  });

  console.log({ "req/s": result.requests.average, p99: result.latency.p99, p97_5: result.latency.p97_5 });
  assert.ok(result.requests.average >= budget.minRequestsPerSecond);
  assert.ok(result.latency.p99 <= budget.maxP99Ms);
  assert.deepEqual(result.errors, 0);
  assert.deepEqual(result.timeouts, 0);
  assert.deepEqual(result.statusCodeStats, { "200": { count: result.requests.total } });
});
