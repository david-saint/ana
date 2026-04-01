import { createHash } from "crypto";

export function computeHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
