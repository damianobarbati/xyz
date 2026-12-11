import type { AuthRegisterRequest } from "types/Auth.ts";
import { createAuthCrypto } from "#api/auth/authCrypto.ts";
import { ENV } from "#api/env.ts";

export const registrationInput = (input: Omit<AuthRegisterRequest, "code">) => {
  const crypto = createAuthCrypto({ secret: ENV.AUTH_SECRET });
  const code = crypto.issueCode({ input: { ...input, scope: "register" } });
  const result = { ...input, code };
  return result;
};
