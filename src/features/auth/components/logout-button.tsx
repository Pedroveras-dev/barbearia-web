import { Button } from "@/components/ui/button";

/** Plain form: works without JavaScript; the handler checks Origin and revokes the session. */
export function LogoutButton() {
  return (
    <form method="post" action="/sair">
      {/* Vercel sends an empty POST without Content-Length, which the body limit refuses (411). */}
      <input type="hidden" name="sair" value="1" />
      <Button type="submit" variant="secondary" size="lg">
        Sair
      </Button>
    </form>
  );
}
