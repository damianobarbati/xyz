import { z } from "zod";

export const UserRowSchema = z.object({
  id: z.uuid(),
  created_at: z.string(),
  updated_at: z.string(),
  email: z.email(),
  name: z.string().min(1).max(100),
  password_hash: z.string(),
  has_2fa: z.boolean(),
  status: z.enum(["unlocked", "locked"]),
  deleted_at: z.string().nullable(),
});

export type UserRow = z.infer<typeof UserRowSchema>;
export type UserRowInsert = Partial<UserRow> & NonNullable<Pick<UserRow, "email" | "name" | "password_hash">>;
export type UserRowUpdate = Partial<UserRow>;
export const UserSchema = UserRowSchema.pick({ id: true, email: true, name: true });
export type User = z.infer<typeof UserSchema>;
