import { TRPCError } from "@trpc/server";
import type { PrismaClient } from "@/generated/prisma/client";

/** The device treats this as success: the change went through the first time, and only the answer got lost. */
export const ALREADY_SAVED = "ALREADY_SAVED";
const STUCK_AFTER_MS = 60_000;

/** Carries out a change a device may send more than once, exactly once. */
export async function once<T extends { ok: boolean }>(db: PrismaClient, id: string, userId: string, run: () => Promise<T>): Promise<T> {
  if (!/^[\w-]{16,64}$/.test(id)) throw new TRPCError({ code: "BAD_REQUEST", message: "Bad change id." });
  const { count } = await db.deviceChange.createMany({ data: { id, userId }, skipDuplicates: true });
  if (count === 0) {
    const before = await db.deviceChange.findUnique({ where: { id } });
    if (before?.userId !== userId) throw new TRPCError({ code: "BAD_REQUEST", message: "Bad change id." });
    if (before.doneAt) throw new TRPCError({ code: "CONFLICT", message: ALREADY_SAVED });
    // Another copy is still being worked on, unless the server stopped halfway.
    const { count: taken } = await db.deviceChange.updateMany({
      where: { id, doneAt: null, createdAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
      data: { createdAt: new Date() },
    });
    if (taken === 0) throw new TRPCError({ code: "TIMEOUT", message: "Still saving. Try again in a moment." });
  }
  const result = await run();
  if (result.ok) await db.deviceChange.update({ where: { id }, data: { doneAt: new Date() } });
  else await db.deviceChange.deleteMany({ where: { id } });
  return result;
}
