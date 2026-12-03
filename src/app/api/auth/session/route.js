import { NextResponse } from "next/server";

import { adminAuth } from "@/server/firebase/admin";
import { ensureUserProfile } from "@/server/services/user.service";
import { isValidOrigin } from "@/server/auth/origin";

import {
  SESSION_COOKIE,
  SESSION_DURATION,
  cookieOptions,
} from "@/server/auth/session";

export async function POST(request) {
  // Protect against cross-origin requests.
  if (!isValidOrigin(request)) {
    return NextResponse.json(
      { success: false, message: "Invalid request origin." },
      { status: 403 }
    );
  }

  const contentType =
    request.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { success: false, message: "Invalid content type." },
      { status: 415 }
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid request." },
      { status: 400 }
    );
  }

  const idToken = body?.idToken;

  if (
    typeof idToken !== "string" ||
    !idToken ||
    idToken.length > 8192
  ) {
    return NextResponse.json(
      { success: false, message: "Invalid authentication token." },
      { status: 400 }
    );
  }

  let decodedToken;

  try {
    decodedToken = await adminAuth.verifyIdToken(
      idToken,
      true
    );
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Authentication failed.",
      },
      { status: 401 }
    );
  }

  // Require a recent Firebase sign-in.
  const currentTime = Math.floor(Date.now() / 1000);

  if (currentTime - decodedToken.auth_time > 300) {
    return NextResponse.json(
      {
        success: false,
        message: "Please sign in again.",
      },
      { status: 401 }
    );
  }

  try {
    // Generate session cookie.
    const sessionCookie =
      await adminAuth.createSessionCookie(idToken, {
        expiresIn: SESSION_DURATION,
      });

    // Create profile only if missing.
    const profile = await ensureUserProfile(decodedToken);

    const response = NextResponse.json({
      success: true,
      newUser: profile.created,
    });

    response.cookies.set(
      SESSION_COOKIE,
      sessionCookie,
      cookieOptions
    );

    response.headers.set("Cache-Control", "no-store");

    return response;
  } catch (error) {
    console.error(
      "Session creation failed:",
      error.code || error.name
    );

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create session.",
      },
      { status: 500 }
    );
  }
}