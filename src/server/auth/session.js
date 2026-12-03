import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";

import { adminAuth } from "@/server/firebase/admin";

export const SESSION_COOKIE = "ezconfig_session";

export const SESSION_DURATION = 5 * 24 * 60 * 60 * 1000;

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: SESSION_DURATION / 1000,
};

export const getSession = cache(async () => {
  // Ensure authentication runs at request time.
  await connection();

  const cookieStore = await cookies();

  const sessionCookie =
    cookieStore.get(SESSION_COOKIE)?.value;

  if (!sessionCookie) {
    return null;
  }

  try {
    return await adminAuth.verifySessionCookie(
      sessionCookie,
      true
    );
  } catch {
    return null;
  }
});