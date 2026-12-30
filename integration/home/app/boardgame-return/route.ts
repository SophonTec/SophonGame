// Login and email verification accept only a local next path. Never relay
// session parameters or accept a caller-supplied destination here.
export function GET(request: Request) {
  const input = new URL(request.url).searchParams;
  const hall = new URL("https://boardgame.sophontex.com/?account=1");
  hall.searchParams.set("lang", input.get("lang") === "en" ? "en" : "zh");
  const from = input.get("from");
  if (from && /^[a-z0-9-]{1,32}$/.test(from)) hall.searchParams.set("from", from);
  return new Response(null, {
    status: 303,
    headers: { Location: hall.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
