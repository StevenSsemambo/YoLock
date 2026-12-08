// POST /functions/v1/device-redeem
// Called by the lock screen when the buyer types an unlock code from the seller.
// Headers: x-device-id, x-device-token
// Body: { code }
import {
  admin, json, normalizeCode, readBody, readDeviceAuth, sha256Hex,
} from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = readDeviceAuth(req);
  if (!auth) return json({ error: "unauthorized" }, 401);

  const body = await readBody(req);
  const code = normalizeCode(body.code);
  if (code.length !== 8) return json({ error: "invalid_code" }, 400);

  const { data, error } = await admin.rpc("agent_redeem", {
    p_device_id: auth.deviceId,
    p_token_hash: await sha256Hex(auth.token),
    p_code_hash: await sha256Hex(code),
  });

  if (error) {
    console.error("agent_redeem failed:", error.message);
    return json({ error: "server_error" }, 500);
  }

  switch (data?.error) {
    case "unauthorized":
      return json({ error: "unauthorized" }, 401);
    case "too_many_attempts":
      return json(data, 429);
    case "invalid_code":
      return json({ error: "invalid_code" }, 400);
  }

  return json(data);
});
