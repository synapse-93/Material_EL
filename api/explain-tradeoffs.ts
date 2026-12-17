import { handleExplainTradeoffs } from "../server/handlers.js";

export async function POST(request: Request): Promise<Response> {
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const result = await handleExplainTradeoffs(body);
  return Response.json(result.body, { status: result.status });
}
