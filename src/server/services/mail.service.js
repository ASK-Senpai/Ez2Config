import "server-only";

import nodemailer from "nodemailer";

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
  message,
}) {
  const transporter = getTransporter();

  const result = await transporter.sendMail({
    from: {
      name: "EZConfig Contact",
      address: process.env.SMTP_EMAIL,
    },

    to: "asksenpai.dev@gmail.com",

    replyTo: email,

    subject: "New EZConfig contact inquiry",

    text: [
      "New contact form submission",
      "",
      `Name: ${name}`,
      `Email: ${email}`,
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