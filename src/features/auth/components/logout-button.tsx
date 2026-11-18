import { Button } from "@/components/ui/button";

/** Plain form: works without JavaScript; the handler checks Origin and revokes the session. */
export function LogoutButton() {
  return (
    <form method="post" action="/sair">
      <Button type="submit" variant="secondary" size="lg">
        Sair
      </Button>
    </form>
  );
}
