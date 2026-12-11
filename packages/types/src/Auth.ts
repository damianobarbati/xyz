import { z } from "zod";
import { UserSchema } from "#types/User.ts";

const PasswordInputSchema = z
  .string()
  .min(1)
  .refine((value) => {
    const valid = new TextEncoder().encode(value).length <= 72;
    return valid;
  }, "Password must contain at most 72 UTF-8 bytes.");

const PasswordSchema = PasswordInputSchema.refine((value) => {
  const valid = value.length >= 10;
  return valid;
}, "Password must contain at least 10 characters.");

const EmailSchema = z.email().transform((email) => email.toLowerCase());

export const AuthRegisterInputSchema = z.object({
  email: EmailSchema,
  name: UserSchema.shape.name,
  password: PasswordSchema,
});

export const AuthLoginInputSchema = z.object({ email: EmailSchema, password: PasswordInputSchema });
export const AuthCodeSchema = z.string().regex(/^[0-9]{5}$/, "Enter the five-digit email code.");

export const AuthCodeRequestSchema = z.discriminatedUnion("scope", [
  AuthRegisterInputSchema.omit({ name: true }).extend({ scope: z.literal("register") }),
  AuthLoginInputSchema.extend({ scope: z.literal("login") }),
]);

export type AuthCodeRequest = z.infer<typeof AuthCodeRequestSchema>;
export const AuthCodeResponseSchema = z.null();
export const AuthRegisterRequestSchema = AuthRegisterInputSchema.extend({ code: AuthCodeSchema });
export type AuthRegisterRequest = z.infer<typeof AuthRegisterRequestSchema>;
export const AuthRegisterResponseSchema = UserSchema;
export type AuthRegisterResponse = z.infer<typeof AuthRegisterResponseSchema>;
export const AuthLoginRequestSchema = AuthLoginInputSchema.extend({ code: AuthCodeSchema.nullable() });
export type AuthLoginRequest = z.infer<typeof AuthLoginRequestSchema>;
export const AuthLoginResponseSchema = UserSchema;
export type AuthLoginResponse = z.infer<typeof AuthLoginResponseSchema>;
export const AuthMeRequestSchema = z.object({});
export const AuthMeResponseSchema = UserSchema;
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;
export const AuthSessionResponseSchema = UserSchema.nullable();
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;
export const AuthHashPasswordRequestSchema = AuthRegisterInputSchema.pick({ password: true });
export type AuthHashPasswordRequest = z.infer<typeof AuthHashPasswordRequestSchema>;
