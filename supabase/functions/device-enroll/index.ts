// POST /functions/v1/device-enroll
// Called once by the installer. Trades the seller's enrollment code for a device token.
// Body: { enrollment_code, hardware_id, hostname?, agent_version? }
import {
  admin, clip, json, newDeviceToken, normalizeCode, readBody, sha256Hex,
} from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const body = await readBody(req);
  const code = normalizeCode(body.enrollment_code);
  const hardwareId = clip(body.hardware_id, 200);
  if (code.length !== 8 || !hardwareId) return json({ error: "invalid_request" }, 400);

  // The plain token is returned to the installer once; only its hash is stored.
  const token = newDeviceToken();

  const { data, error } = await admin.rpc("agent_enroll", {
    p_code_hash: await sha256Hex(code),
    p_token_hash: await sha256Hex(token),
    p_hardware_id: hardwareId,
    p_hostname: clip(body.hostname, 200),
    p_agent_version: clip(body.agent_version, 50),
  });

  if (error) {
    console.error("agent_enroll failed:", error.message);
    return json({ error: "server_error" }, 500);
  }
  if (data?.error) return json({ error: data.error }, 400);

  return json({ ...data, device_token: token });
});
