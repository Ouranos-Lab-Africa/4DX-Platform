import { type NextAuthOptions } from "next-auth";
import AzureADProvider from "next-auth/providers/azure-ad";
import CredentialsProvider from "next-auth/providers/credentials";
import { type JWT } from "next-auth/jwt";
import { type Session } from "next-auth";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { microsoftApp } from "./outlook";
import { checkBooleanRateLimit, clearRateLimit, getRequestIp } from "./rateLimit";

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Only with the company's own tenant. Someone from outside can put any address on
 * a Microsoft account of theirs, and people are matched by address.
 */
function microsoftProvider() {
  const app = microsoftApp();
  return app && /^[\w.-]+$/.test(app.tenantId) && !["common", "organizations", "consumers"].includes(app.tenantId) ? AzureADProvider(app) : null;
}

const providers: NextAuthOptions["providers"] = [
  CredentialsProvider({
    name: "credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials, req) {
      if (!credentials?.email || !credentials?.password) {
        return null;
      }

      const normalizedEmail = credentials.email.toLowerCase().trim();
      if (!emailRegex.test(normalizedEmail)) {
        return null;
      }

      const ip = getRequestIp(req as Request);
      const attemptsKey = `login:${ip}:${normalizedEmail}`;
      const allowed = checkBooleanRateLimit({
        key: attemptsKey,
        limit: 5,
        windowMs: 15 * 60 * 1000,
      });

      if (!allowed) {
        throw new Error("TooManyAttempts");
      }

      const user = await db.user.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          name: true,
          passwordHash: true,
          deactivatedAt: true,
        },
      });

      if (!user) {
        return null;
      }

      const passwordMatch = await bcrypt.compare(
        credentials.password,
        user.passwordHash,
      );

      if (!passwordMatch) {
        return null;
      }

      // Only failed sign-ins count toward the limit.
      clearRateLimit(attemptsKey);

      // Said only to someone who knows the password.
      if (user.deactivatedAt) throw new Error("SwitchedOff");

      return {
        id: user.id,
        email: user.email,
        name: user.name,
      };
    },
  }),
];

const azureProvider = microsoftProvider();
if (azureProvider) {
  providers.push(azureProvider);
}

export const authOptions: NextAuthOptions = {
  providers,
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60, // 8 hours
  },
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "azure-ad") return true;

      const email = user.email?.toLowerCase().trim();
      if (!email) return false;

      const existingUser = await db.user.findUnique({ where: { email } });
      return Boolean(existingUser && !existingUser.deactivatedAt);
    },
    async jwt({ token, user, account }) {
      // Microsoft's own id means nothing here; that person is found by address below.
      if (user?.id && account?.provider !== "azure-ad") token.id = user.id;
      if (!token.id && token.email) {
        const existingUser = await db.user.findUnique({
          where: { email: token.email.toLowerCase() },
          select: { id: true, name: true, email: true },
        });
        if (existingUser) {
          token.id = existingUser.id;
          token.name = existingUser.name;
          token.email = existingUser.email;
        }
      }
      return token;
    },
    session({ session, token }: { session: Session; token: JWT }) {
      if (session.user) {
        session.user = {
          ...session.user,
          id: token.id as string,
        } as Session["user"];
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
