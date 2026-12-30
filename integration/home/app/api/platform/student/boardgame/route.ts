import { request as httpRequest } from "node:http";
import { requireStudentRequestContext, studentSessionCredentialsFromHeaders } from "@/lib/platform/student-session-context";
import { boardgameEntry } from "@/app/student/boardgame/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(status: number, value: unknown = {}) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

// This endpoint never forwards cookies, tokens, or caller-supplied player IDs.
function queryRoom(input: object) {
  if (!process.env.BOARDGAME_STUDENT_SOCKET) return Promise.resolve(reply(503));
  return new Promise<Response>((resolve, reject) => {
    const req = httpRequest({
      socketPath: process.env.BOARDGAME_STUDENT_SOCKET!,
      path: "/student", method: "POST", agent: false,
      headers: { "Content-Type": "application/json" },
    }, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { data += chunk; });
      res.on("error", reject);
      res.on("end", () => {
        try {
          resolve(reply(res.statusCode || 503, JSON.parse(data)));
        } catch (error) { reject(error); }
      });
    });
    req.on("error", reject);
    req.setTimeout(4000, () => req.destroy(new Error("Timeout")));
    req.end(JSON.stringify(input));
  });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") || new URL(request.url).host;
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
    (origin && origin !== "https://" + host && !(process.env.NODE_ENV === "development" && origin === "http://" + host))) return reply(403);
  if (!studentSessionCredentialsFromHeaders(request.headers)) return reply(401);
  if (request.headers.get("content-type") !== "application/json" ||
    Number(request.headers.get("content-length")) > 1024) return reply(400);
  const raw = await request.text();
  if (raw.length > 1024) return reply(413);
  let input;
  try { input = JSON.parse(raw); } catch { return reply(400); }
  if (!boardgameEntry(input?.game)) return reply(400);
  const auth = await requireStudentRequestContext(request, {
    credentials: null, credentialSource: "body_or_headers",
    rateLimit: { routeScope: "home.platform.student_boardgame", limit: 120, deviceLimit: 120, ipLimit: 2400, windowSeconds: 60 },
  });
  if (!auth.ok) return reply(auth.response.status === 429 ? 429 : 401);
  const { householdId, studentId } = auth.context.actor;
  try {
    return await queryRoom({ householdId, studentId, game: input.game, body: input.body });
  } catch { return reply(503); }
}
