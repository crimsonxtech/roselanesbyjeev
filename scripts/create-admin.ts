import "dotenv/config";
import { auth } from "@/lib/auth";

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD.");
  await auth.api.signUpEmail({ body: { name: "Admin", email, password } });
  console.log("Admin created.");
}

main();