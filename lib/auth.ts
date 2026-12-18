import { PETAL_HOST } from "./studios";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "./prisma";

const productionAuthUrl = "https://www.roselanesbyjeev.in";
const configuredAuthUrl = process.env.BETTER_AUTH_URL;
const deploymentHosts = [
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
].filter((host): host is string => Boolean(host));

const allowedHosts = [
  PETAL_HOST,
  "www.roselanesbyjeev.in",
  "roselanesbyjeev.in",
  "roselanesbyjeev-git-main-crimsonxtech.vercel.app",
  ...deploymentHosts,
];
if (configuredAuthUrl) allowedHosts.push(new URL(configuredAuthUrl).host);
if (process.env.NODE_ENV === "development") allowedHosts.push("petalstories.localhost:3000", "localhost:3000", "127.0.0.1:3000");

export const auth = betterAuth({
  baseURL: {
    allowedHosts,
    protocol: process.env.VERCEL === "1" ? "https" : "auto",
    fallback: configuredAuthUrl ??
      (process.env.NODE_ENV === "development" ? "http://localhost:3000" : productionAuthUrl),
  },
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  // Admin accounts are provisioned by scripts/create-admin.ts.
  disabledPaths: ["/sign-up/email"],
  emailAndPassword: {
    enabled: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
  },
});