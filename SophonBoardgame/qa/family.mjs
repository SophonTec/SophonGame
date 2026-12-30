import assert from "node:assert/strict";
import { paths } from "../deploy/platform-paths.mjs";
const household = { id: crypto.randomUUID(), status: "active" };
const students = ["甲", "乙", "丙"].map((displayName, i) => ({
  id: crypto.randomUUID(),
  displayName,
  householdId: household.id,
  guardianPermissionLevel: i === 2 ? "viewer" : "owner",
  status: "active",
  loginEnabled: true,
}));
const user = { id: crypto.randomUUID(), username: "private@sophontex.com" };
const attempts = new Map(),
  sessions = new Map();
export const fixture = { revoked: false, fail: false };
export async function platform(url, opts) {
  const path = new URL(url).pathname;
  assert.equal(new URL(url).origin, "http://127.0.0.1:13000");
  const body = JSON.parse(opts.body || "{}");
  const cookie = opts.headers.Cookie;
  if (cookie) assert.match(cookie, /^sophon_admin_session=fixture\w*$/);
  const ok = (payload) => Response.json(payload);
  const deny = () => Response.json({}, { status: 401 });
  if (fixture.fail) return Response.json({}, { status: 503 });
  if (path === "/api/auth/me") return cookie ? ok({ user }) : deny();
  if (path === paths.guardianStudents)
    return cookie ? ok({ household, students }) : deny();
  const expiresAt = new Date(Date.now() + 300000).toISOString();
  if (path === paths.studentLoginPairingRequests) {
    const id = crypto.randomUUID(),
      item = {
        pairingRequest: { id, expiresAt },
        pairingCode: crypto.randomUUID(),
        claimToken: crypto.randomUUID(),
      };
    attempts.set(id, { ...item, deviceId: body.deviceId });
    return ok(item);
  }
  if (path === paths.studentLoginSessionTouch) {
    const session = sessions.get(body.sessionToken);
    if (
      !session ||
      fixture.revoked ||
      body.studentId !== session.studentId ||
      body.deviceId !== session.deviceId
    )
      return deny();
    return ok({
      session,
      student: students.find((s) => s.id === session.studentId),
    });
  }
  const item = attempts.get(path.split("/").at(-2));
  if (!item) return deny();
  if (path.endsWith("/approve")) {
    if (
      !cookie ||
      item.pairingCode !== body.pairingCode ||
      !students.some((s) => s.id === body.studentId)
    )
      return deny();
    item.pairing = {
      householdId: household.id,
      deviceId: item.deviceId,
      studentId: body.studentId,
    };
    return ok({ pairing: item.pairing });
  }
  if (
    path.endsWith("/claim") &&
    item.pairing &&
    body.claimToken === item.claimToken &&
    body.deviceId === item.deviceId
  ) {
    const sessionToken = crypto.randomUUID();
    const session = {
      id: crypto.randomUUID(),
      ...item.pairing,
      clientAppId: "web",
      status: "active",
      sessionKind: "student_device",
      expiresAt,
    };
    sessions.set(sessionToken, session);
    return ok({ sessionToken, session });
  }
  return deny();
}
