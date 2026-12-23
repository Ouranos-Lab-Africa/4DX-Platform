import { z } from "zod";
import { markSeen } from "../notify";
import { router, protectedProcedure } from "../trpc";

export const notificationsRouter = router({
  // Get all unread notifications for the logged in user
  getUnread: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.notification.findMany({
      where: {
        userId: (ctx.session.user as any).id,
        readAt: null,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  }),

  // Recent notifications (read and unread) for the bell menu
  recent: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.notification.findMany({
      where: { userId: (ctx.session.user as any).id },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
  }),

  // Mark a notification as read
  markRead: protectedProcedure
    .input(z.object({ notificationId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.notification.updateMany({
        where: { id: input.notificationId, userId: (ctx.session.user as any).id },
        data: { readAt: new Date() },
      });
      return { ok: true };
    }),

  // The person opened the task, goal, meeting or team itself, without going through the bell
  seen: protectedProcedure.input(z.object({ link: z.string().max(300) })).mutation(async ({ ctx, input }) => {
    return { count: await markSeen(ctx.db, (ctx.session.user as any).id, input.link) };
  }),

  // Mark all notifications as read
  markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
    return ctx.db.notification.updateMany({
      where: {
        userId: (ctx.session.user as any).id,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
  }),

  // Get notification count — for the badge on the bell icon
  getUnreadCount: protectedProcedure.query(async ({ ctx }) => {
    const count = await ctx.db.notification.count({
      where: {
        userId: (ctx.session.user as any).id,
        readAt: null,
      },
    });
    return { count };
  }),
});
