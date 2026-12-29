/**
 * Supabase simulado y mínimo para probar la revisión registral sin tocar la base
 * real. Guarda en memoria las dos tablas y responde lo justo para una sesión de
 * super admin. Solo usa el ejemplo inventado del repo.
 *
 *   node scripts/qa/registryReviewFixture.mjs   (puerto 9999)
 */
import http from "node:http";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

export const USER_ID = "00000000-0000-4000-8000-000000000001";
const USER = {
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "qa@example.com",
  app_metadata: {},
  user_metadata: {},
  created_at: "2025-01-01T00:00:00Z",
};
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** Sesión falsa: solo la acepta este servidor simulado. */
export function fakeSession() {
  const exp = Math.floor(Date.now() / 1000) + 86_400;
  return {
    access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, role: "authenticated", exp })}.qa`,
    refresh_token: "qa",
    token_type: "bearer",
    expires_in: 86_400,
    expires_at: exp,
    user: USER,
  };
}

export function startFixture(port = 9999) {
  const tables = {
    registry_reviews: [],
    registry_review_internal: [],
    app_roles: [{ user_id: USER_ID, role: "super_admin" }],
    profiles: [
      { id: USER_ID, user_id: USER_ID, display_name: "QA", account_type: "geocapitals_team" },
    ],
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    const send = (body, status = 200) => {
      res.writeHead(status, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
      });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send({});
    if (url.pathname === "/auth/v1/user") return send(USER);
    if (url.pathname.startsWith("/storage/v1/object/upload/sign/")) {
      if (req.method === "PUT") return send({ Key: "ok" });
      return send({ url: `${url.pathname.replace("/storage/v1", "")}?token=qa` });
    }
    if (url.pathname.startsWith("/storage/v1/object/sign/"))
      return send({
        signedURL: `${url.pathname.replace("/storage/v1", "")}?token=qa`,
      });
    if (url.pathname.startsWith("/rest/v1/rpc/")) return send(null);

    const rows = tables[url.pathname.replace("/rest/v1/", "")];
    if (!rows) return send([]);
    const filters = [...url.searchParams].filter(([, v]) => v.startsWith("eq."));
    const match = (r) => filters.every(([k, v]) => String(r[k]) === v.slice(3));
    let result = rows.filter(match);
    if (req.method === "POST") {
      const row = {
        id: randomUUID(),
        created_at: new Date().toISOString(),
        file_path: null,
        file_name: null,
        token_hash: null,
        expires_at: null,
        revoked_at: null,
        files: [],
        ...JSON.parse(raw),
      };
      rows.push(row);
      result = [row];
    }
    if (req.method === "PATCH") result.forEach((r) => Object.assign(r, JSON.parse(raw)));
    if (!(req.headers.accept ?? "").includes("vnd.pgrst.object")) return send(result);
    return result.length === 1
      ? send(result[0])
      : send({ code: "PGRST116", message: "0 rows", details: "The result contains 0 rows" }, 406);
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await startFixture();
