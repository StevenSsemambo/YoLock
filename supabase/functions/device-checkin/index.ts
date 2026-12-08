// POST /functions/v1/device-checkin
// Called by the Windows service every ~60 seconds while online.
// Headers: x-device-id, x-device-token
// Body: { hardware_id?, agent_version? }
import { admin, clip, json, readBody, readDeviceAuth, sha256Hex } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = readDeviceAuth(req);
  if (!auth) return json({ error: "unauthorized" }, 401);

  const body = await readBody(req);

  const { data, error } = await admin.rpc("agent_checkin", {
    p_device_id: auth.deviceId,
    p_token_hash: await sha256Hex(auth.token),
    p_hardware_id: clip(body.hardware_id, 200),
    p_agent_version: clip(body.agent_version, 50),
  });

  if (error) {
    console.error("agent_checkin failed:", error.message);
    return json({ error: "server_error" }, 500);
  }
  if (data?.error === "unauthorized") return json({ error: "unauthorized" }, 401);

  return json(data);
});
