import { ApplicationError } from "nano-fw";

export const ERRORS = {
  ASSISTANT_UNAVAILABLE: new ApplicationError(
    503,
    "ASSISTANT_UNAVAILABLE",
    "The assistant is unavailable. Try again later.",
  ),
  INVALID_CREDENTIALS: new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials"),
  INVALID_TOKEN: new ApplicationError(401, "INVALID_TOKEN", "Invalid token"),
  INVALID_CODE: new ApplicationError(422, "INVALID_CODE", "Invalid or expired email code"),
  INVALID_2FA_CODE: new ApplicationError(401, "INVALID_2FA_CODE", "Invalid or expired login code"),
  CODE_NOT_REQUIRED: new ApplicationError(409, "CODE_NOT_REQUIRED", "Email code is not required"),
  AUTH_RATE_LIMITED: new ApplicationError(429, "AUTH_RATE_LIMITED", "Too many attempts. Try again later."),
  EMAIL_DELIVERY_FAILED: new ApplicationError(502, "EMAIL_DELIVERY_FAILED", "Unable to send email. Try again later."),
  EMAIL_EXISTS: new ApplicationError(409, "EMAIL_EXISTS", "Email already registered"),
};
