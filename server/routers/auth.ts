import { z } from "zod";
import { router, publicProcedure, protectedProcedure } from "../trpc";
import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { emailWorks, sendPasswordResetEmail } from "../email";
import { checkRateLimit, getRequestIp } from "../rateLimit";

const emailSchema = z.string().trim().toLowerCase().email();
const passwordSchema = z.string().min(8);

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getFrontendUrl() {
  return (
    process.env.PASSWORD_RESET_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_NEXTAUTH_URL ||
    process.env.NEXTAUTH_URL ||
    "http://localhost:3001"
  ).replace(/\/$/, "");
}

export const authRouter = router({
  me: protectedProcedure.query(async ({ ctx }) => {
    const user = await ctx.db.user.findUnique({
      where: { id: ctx.userId },
      select: {
        id: true,
        name: true,
        email: true,
        orgMemberships: {
          orderBy: { id: "asc" },
          take: 1,
          select: { role: true, org: { select: { id: true, slug: true, name: true, timezone: true } } },
        },
        teamMemberships: {
          where: { team: { archivedAt: null } },
          select: { role: true, team: { select: { id: true, name: true, slug: true } } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });

    const membership = user.orgMemberships[0] ?? null;
    const teams = user.teamMemberships.map((m) => ({ ...m.team, role: m.role }));
    const orgRole = membership?.role ?? null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      orgRole,
      org: membership?.org ?? null,
      teams,
      isOrgLeader: orgRole === "MD" || orgRole === "MD_ASSISTANT",
      isAdmin: orgRole === "ADMIN",
      leadsATeam: teams.some((t) => t.role === "LEAD"),
      managesATeam: teams.some((t) => t.role === "LEAD" || t.role === "DEPUTY"),
    };
  }),

  requestPasswordReset: publicProcedure
    .input(z.object({ email: emailSchema }))
    .mutation(async ({ ctx, input }) => {
      const ip = getRequestIp(ctx.req);
      checkRateLimit({
        key: `password-reset:ip:${ip}`,
        limit: 8,
        windowMs: 15 * 60 * 1000,
      });
      checkRateLimit({
        key: `password-reset:email:${input.email}`,
        limit: 3,
        windowMs: 60 * 60 * 1000,
      });

      // Said before looking anyone up, so it gives nothing away about who has an account.
      if (!emailWorks() && process.env.NODE_ENV === "production") {
        return { success: false, emailSent: false, message: "We can't send emails yet. Ask your Admin to set a new password for you. It takes them a few seconds." };
      }

      const user = await ctx.db.user.findUnique({ where: { email: input.email } });

      if (user && !user.deactivatedAt) {
        const token = crypto.randomBytes(32).toString("base64url");
        const tokenHash = hashToken(token);
        await ctx.db.passwordResetToken.create({
          data: {
            tokenHash,
            userId: user.id,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000),
          },
        });

        const resetUrl = `${getFrontendUrl()}/reset-password?token=${encodeURIComponent(token)}`;
        const emailSent = await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          resetUrl,
        });

        if (!emailSent && process.env.NODE_ENV !== "production") {
          return {
            success: true,
            emailSent: false,
            resetUrl,
            message: "Email delivery is not configured. Use the local reset link below.",
          };
        }
      }

      return {
        success: true,
        emailSent: true,
        message: "If an account exists for that email, a reset link has been sent.",
      };
    }),

  resetPassword: publicProcedure
    .input(
      z.object({
        token: z.string().min(20),
        password: passwordSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tokenHash = hashToken(input.token);
      const resetToken = await ctx.db.passwordResetToken.findUnique({
        where: { tokenHash },
      });

      if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This reset link is invalid or has expired.",
        });
      }

      const passwordHash = await bcrypt.hash(input.password, 12);

      await ctx.db.$transaction([
        ctx.db.user.update({
          where: { id: resetToken.userId },
          data: { passwordHash },
        }),
        ctx.db.passwordResetToken.update({
          where: { id: resetToken.id },
          data: { usedAt: new Date() },
        }),
        ctx.db.passwordResetToken.deleteMany({
          where: {
            userId: resetToken.userId,
            usedAt: null,
            id: { not: resetToken.id },
          },
        }),
      ]);

      return { success: true };
    }),

  changePassword: protectedProcedure
    .input(
      z.object({
        currentPassword: z.string().min(1),
        newPassword: passwordSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = (ctx.session.user as any).id;
      const user = await ctx.db.user.findUnique({ where: { id: userId } });

      if (!user) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found." });
      }

      const passwordMatch = await bcrypt.compare(input.currentPassword, user.passwordHash);
      if (!passwordMatch) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Current password is incorrect.",
        });
      }

      const passwordHash = await bcrypt.hash(input.newPassword, 12);
      await ctx.db.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });

      await ctx.db.notification.create({
        data: {
          userId: user.id,
          type: "PASSWORD_CHANGED",
          payloadJson: { title: "Your password was changed", body: "If this wasn't you, tell your Admin straight away." },
        },
      });

      return { success: true };
    }),

  signup: publicProcedure
    .input(
      z.object({
        name: z.string().min(1),
        email: emailSchema,
        password: passwordSchema,
        token: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const invite = await ctx.db.invite.findUnique({
        where: { token: input.token },
        include: {
          org: true,
          team: true,
        },
      });

      if (!invite) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invite token is invalid.",
        });
      }

      if (invite.usedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This invite has already been used.",
        });
      }

      if (invite.expiresAt < new Date()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This invite has expired.",
        });
      }

      const normalizedEmail = input.email;

      if (invite.email && invite.email.toLowerCase() !== normalizedEmail) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Signup email must match invite email.",
        });
      }

      const existing = await ctx.db.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (existing) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "An account with this email already exists.",
        });
      }

      const passwordHash = await bcrypt.hash(input.password, 12);

      const user = await ctx.db.user.create({
        data: {
          name: input.name,
          email: normalizedEmail,
          passwordHash,
        },
      });

      await ctx.db.orgMembership.create({
        data: {
          userId: user.id,
          orgId: invite.orgId,
          role: "MEMBER",
        },
      });

      if (invite.teamId) {
        await ctx.db.teamMembership.create({
          data: {
            userId: user.id,
            teamId: invite.teamId,
            role: "MEMBER",
          },
        });
      }

      await ctx.db.invite.update({
        where: { id: invite.id },
        data: { usedAt: new Date() },
      });

      return { id: user.id, email: user.email };
    }),
});
