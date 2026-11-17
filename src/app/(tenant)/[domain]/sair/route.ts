import { handleLogout } from "@/features/auth";

export async function POST(_request: Request, context: RouteContext<"/[domain]/sair">): Promise<Response> {
  const { domain } = await context.params;
  return handleLogout(domain);
}
