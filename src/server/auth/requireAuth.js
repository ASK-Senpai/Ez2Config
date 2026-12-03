import "server-only";

import { redirect } from "next/navigation";
import { getSession } from "./session";

export async function requireAuth() {
  const user = await getSession();

  if (!user) {
    redirect("/login");
  }

  return user;
}