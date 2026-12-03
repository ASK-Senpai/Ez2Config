import { NextResponse } from "next/server";

import { isValidOrigin } from "@/server/auth/origin";

import {
  SESSION_COOKIE,
  cookieOptions,
} from "@/server/auth/session";

export async function POST(request) {
  if (!isValidOrigin(request)) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid request origin.",
      },
      { status: 403 }
    );
  }

  const response = NextResponse.json({
    success: true,
  });

  response.cookies.set(SESSION_COOKIE, "", {
    ...cookieOptions,
    maxAge: 0,
  });

  response.headers.set("Cache-Control", "no-store");

  return response;
}