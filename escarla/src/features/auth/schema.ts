import { z } from "zod";
import { limits } from "@/lib/vocabulary";

export const email = z
  .string({ error: "required" })
  .trim()
  .toLowerCase()
  .pipe(z.email("email").max(254, "email"));
/** Checked for length only when signing in, so an old password is never refused for its shape. */
export const currentPassword = z.string({ error: "required" }).min(1, "required").max(256, "password_long");
export const newPassword = z
  .string({ error: "required" })
  .min(limits.password.min, "password_length")
  .refine((value) => new TextEncoder().encode(value).length <= limits.password.max, "password_long");
export const sixDigits = z
  .string({ error: "code" })
  .transform((value) => value.replace(/\D/g, ""))
  .pipe(z.string().length(6, "code"));
