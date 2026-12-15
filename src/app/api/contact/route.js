import { NextResponse } from "next/server";

import { enquiryCategories } from "@/lib/config/contact";
import { isValidOrigin } from "@/server/auth/origin";
import { sendContactEmail } from "@/server/services/mail.service";

const maxBodyBytes = 16000;
const emailPattern = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

function failure(message, status) {
  return NextResponse.json({ success: false, message }, { status });
}

function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request) {
  if (!isValidOrigin(request)) {
    return failure("Invalid request origin.", 403);
  }

  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return failure("Invalid content type.", 415);
  }

  if (Number(request.headers.get("content-length")) > maxBodyBytes) {
    return failure("Request is too large.", 413);
  }

  let body;
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > maxBodyBytes) {
      return failure("Request is too large.", 413);
    }
    body = JSON.parse(rawBody);
  } catch {
    return failure("Invalid request.", 400);
  }

  if (body?.website) {
    return failure("Unable to accept this submission. Please email customer support.", 400);
  }

  const name = trimmed(body?.name);
  const email = trimmed(body?.email);
  const category = trimmed(body?.category);
  const message = trimmed(body?.message);

  if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name) ||
      email.length > 254 || !emailPattern.test(email) ||
      !enquiryCategories.includes(category) || !message || message.length > 2000) {
    return failure("Check your name, email address, enquiry category and message, then try again.", 400);
  }

  try {
    await sendContactEmail({ name, email, category, message });
    return NextResponse.json({ success: true, message: "Your message has been accepted for delivery." });
  } catch (error) {
    console.error("Contact email failed", { code: error.code, responseCode: error.responseCode });
    return failure("We could not send your message. Please try again or email customer support.", 502);
  }
}
