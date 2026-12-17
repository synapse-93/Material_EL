import { handleHealth } from "../server/handlers";

export async function GET(): Promise<Response> {
  const result = handleHealth();
  return Response.json(result.body, { status: result.status });
}
