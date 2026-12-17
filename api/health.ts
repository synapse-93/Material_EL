import { handleHealth } from "../server/handlers.js";

export async function GET(): Promise<Response> {
  const result = handleHealth();
  return Response.json(result.body, { status: result.status });
}
