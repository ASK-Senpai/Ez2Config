import { NextResponse } from "next/server";

import { sendContactEmail } from "@/server/services/mail.service";
import { isValidOrigin } from "@/server/auth/origin";

export async function POST(request) {
  // Origin validation
  if (!isValidOrigin(request)) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid request origin.",
      },
      { status: 403 }
    );
  }

  // Content type validation
  if (
    !request.headers
      .get("content-type")
      ?.includes("application/json")
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid content type.",
      },
      { status: 415 }
    );
  }

  let body;

  try {
    const rawBody = await request.text();

    if (Buffer.byteLength(rawBody, "utf8") > 16000) {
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

  // Honeypot
  if (body?.website) {
    return NextResponse.json({
      success: true,
      message: "Message submitted.",
    });
  }

  const name =
    typeof body?.name === "string"
      ? body.name.trim()
      : "";

  const email =
    typeof body?.email === "string"
      ? body.email.trim()
      : "";

  const message =
    typeof body?.message === "string"
      ? body.message.trim()
      : "";

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Server-side validation
  if (
    !name ||
    name.length > 100 ||
    !emailPattern.test(email) ||
    email.length > 254 ||
    !message ||
    message.length > 2000
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Please enter valid contact details.",
      },
      { status: 400 }
    );
  }

  try {
    await sendContactEmail({
      name,
      email,
      message,
    });

    return NextResponse.json({
      success: true,
      message: "Your message has been sent successfully.",
    });
  }  catch (error) {
  console.error("Contact email failed:", {
    code: error.code,
    responseCode: error.responseCode,
    command: error.command,
  });

  return NextResponse.json(
    {
      success: false,
      message: "Unable to send your message. Please try again.",
    },
    { status: 500 }
  );
 }
}