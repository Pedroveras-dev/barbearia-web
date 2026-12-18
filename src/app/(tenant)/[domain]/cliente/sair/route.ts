import { handleCustomerLogout } from "@/features/customer-account";

export async function POST(_request: Request, context: RouteContext<"/[domain]/cliente/sair">): Promise<Response> {
  const { domain } = await context.params;
  return handleCustomerLogout(domain);
}
