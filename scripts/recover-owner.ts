import { parseArgs } from "node:util";

import { closeDb } from "@/server/db/client";
import { issueOwnerRecovery } from "@/server/platform/onboarding";

import { loadLocalEnv } from "./load-local-env";
import { printOneTimeCode } from "./one-time-code";

// Manual owner recovery (procedure in docs/claude/AUTENTICACAO.md):
// npm run auth:recover-owner -- --shop minha-barbearia --user dono --operator "Nome" \
//   --confirmed-via "ligação para o telefone do contrato" --reason "dono esqueceu a senha"
async function main(): Promise<void> {
  loadLocalEnv();
  const { values } = parseArgs({
    options: {
      shop: { type: "string" },
      user: { type: "string" },
      operator: { type: "string" },
      reason: { type: "string" },
      "confirmed-via": { type: "string" },
    },
  });
  const result = await issueOwnerRecovery(
    {
      shopSlug: values.shop,
      username: values.user,
      operator: values.operator,
      reason: values.reason,
      confirmedVia: values["confirmed-via"],
    },
    new Date(),
  );
  if (!result.ok) {
    console.error(`Falha (${result.error.code}): ${result.error.message}`);
    process.exitCode = 1;
    return;
  }
  printOneTimeCode("recuperar o acesso do dono", result.data);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
