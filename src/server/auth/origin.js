import "server-only";

export function isValidOrigin(request) {
  const origin = request.headers.get("origin");
  const appUrl = process.env.APP_URL;

  if (!origin || !appUrl) {
    return false;
  }

  try {
    return origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}