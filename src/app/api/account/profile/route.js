import { NextResponse } from "next/server";

import { getSession } from "@/server/auth/session";
import { isValidOrigin } from "@/server/auth/origin";

import {
  updateUserProfile,
} from "@/server/services/user.service";

export async function PATCH(request) {
  if (!isValidOrigin(request)) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid request origin.",
      },
      { status: 403 }
    );
  }

  const user = await getSession();

  if (!user) {
    return NextResponse.json(
      {
        success: false,
        message: "Unauthorized.",
      },
      { status: 401 }
    );
  }

  const contentType =
    request.headers.get("content-type") || "";

  if (
    contentType.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid content type.",
      },
      { status: 415 }
    );
  }

  const contentLength = Number(
    request.headers.get("content-length") || 0
  );

  if (contentLength > 2048) {
    return NextResponse.json(
      {
        success: false,
        message: "Request is too large.",
      },
      { status: 413 }
    );
  }

  let body;

  try {
    const rawBody = await request.text();

    if (Buffer.byteLength(rawBody, "utf8") > 2048) {
      return NextResponse.json(
        {
          success: false,
          message: "Request is too large.",
        },
        { status: 413 }
      );
    }

    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid request.",
      },
      { status: 400 }
    );
  }

  const displayName =
    typeof body?.displayName === "string"
      ? body.displayName.trim()
      : "";

  if (
    !displayName ||
    displayName.length > 80 ||
    /[\u0000-\u001F\u007F]/.test(displayName)
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Enter a valid name of 1 to 80 characters.",
      },
      { status: 400 }
    );
  }

  try {
    const profile = await updateUserProfile(displayName);

    return NextResponse.json(
      {
        success: true,
        message: "Profile updated successfully.",
        profile: profile,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error(
      "Profile update failed:",
      error.code || error.name
    );

    return NextResponse.json(
      {
        success: false,
        message: "Unable to update profile.",
      },
      { status: 500 }
    );
  }
}
