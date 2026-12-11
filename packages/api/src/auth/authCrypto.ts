import { createHmac, timingSafeEqual } from "node:crypto";

type CodeInput =
  | { scope: "register"; email: string; password: string }
  | { scope: "login"; email: string; password_hash: string };

type SessionState = { id: string; email: string; password_hash: string };
type CodeOptions = { input: CodeInput; minute?: number };
type VerifyOptions = CodeOptions & { code: string };

export const createAuthCrypto = ({ secret }: { secret: string }) => {
  const codeKey = createHmac("sha256", secret).update("email-code:v1").digest();
  const sessionKey = createHmac("sha256", secret).update("session-state:v1").digest();

  const issueCode = ({ input, minute = Math.floor(Date.now() / 60_000) }: CodeOptions) => {
    const timestamp = new Date(minute * 60_000).toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const credential = input.scope === "register" ? input.password : input.password_hash;
    const message = JSON.stringify([input.scope, input.email, credential, timestamp]);
    const digest = createHmac("sha256", codeKey).update(message).digest();
    const result = String(digest.readUInt32BE(0) % 100_000).padStart(5, "0");
    return result;
  };

  const verifyCode = ({ input, code, minute = Math.floor(Date.now() / 60_000) }: VerifyOptions) => {
    if (typeof code !== "string" || !/^[0-9]{5}$/.test(code)) return false;

    const provided = Buffer.from(code);
    let matches = false;

    for (let offset = 0; offset < 10; offset += 1) {
      const candidate = Buffer.from(issueCode({ input, minute: minute - offset }));

      matches = timingSafeEqual(provided, candidate) || matches;
    }

    return matches;
  };

  const sessionTag = ({ id, email, password_hash }: SessionState) => {
    const message = JSON.stringify([id, email, password_hash]);
    const result = createHmac("sha256", sessionKey).update(message, "utf8").digest().subarray(0, 16);
    return result;
  };

  const issueCookie = (state: SessionState) => {
    const bytes = Buffer.from(state.id.replaceAll("-", ""), "hex");
    const result = Buffer.concat([bytes, sessionTag(state)]).toString("base64url");
    return result;
  };

  const readCookie = ({ cookie }: { cookie: string }) => {
    if (!/^[A-Za-z0-9_-]{43}$/.test(cookie)) return null;

    const bytes = Buffer.from(cookie, "base64url");
    if (bytes.length !== 32 || bytes.toString("base64url") !== cookie) return null;

    const hex = bytes.subarray(0, 16).toString("hex");
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return null;

    const result = { id, tag: bytes.subarray(16) };
    return result;
  };

  const verifyCookie = ({ cookie, state }: { cookie: string; state: SessionState }) => {
    const decoded = readCookie({ cookie });
    const result = decoded !== null && decoded.id === state.id && timingSafeEqual(decoded.tag, sessionTag(state));
    return result;
  };

  const result = { issueCode, verifyCode, issueCookie, readCookie, verifyCookie };
  return result;
};
