import { NextResponse } from "next/server";

export function privateResponse(data, status = 200) {
    return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function readBuildBody(request) {
    if ((request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() !== "application/json") {
        return { error: "Invalid content type.", status: 415 };
    }
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 16384) return { error: "Request is too large.", status: 413 };
    try {
        const text = await request.text();
        if (Buffer.byteLength(text, "utf8") > 16384) return { error: "Request is too large.", status: 413 };
        const body = JSON.parse(text);
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
        return { body };
    } catch {
        return { error: "Invalid request.", status: 400 };
    }
}

