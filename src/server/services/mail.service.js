import "server-only";

import nodemailer from "nodemailer";
import { business } from "@/lib/config/business";

function getTransporter() {
  const email = process.env.SMTP_EMAIL;
  const password = process.env.SMTP_PASSWORD;

  if (!email || !password) {
    throw new Error("SMTP credentials are missing.");
  }

  return nodemailer.createTransport({
    service: "gmail",

    auth: {
      user: email,
      pass: password,
    },

    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function sendContactEmail({
  name,
  email,
  category,
  message,
}) {
  const transporter = getTransporter();

  const result = await transporter.sendMail({
    from: {
      name: `${business.name} Contact`,
      address: process.env.SMTP_EMAIL,
    },

    to: business.supportEmail,

    replyTo: { address: email },

    subject: `${business.name} enquiry — ${category}`,

    text: [
      "New contact form submission",
      "",
      `Name: ${name}`,
      `Email: ${email}`,
      `Category: ${category}`,
      "",
      "Message:",
      message,
    ].join("\n"),
  });

  if (!result.accepted?.length) {
    throw new Error("Email was not accepted.");
  }

  return result;
}