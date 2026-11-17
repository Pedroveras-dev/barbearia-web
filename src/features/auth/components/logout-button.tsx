/** Plain form: works without JavaScript; the handler checks Origin and revokes the session. */
export function LogoutButton() {
  return (
    <form method="post" action="/sair">
      <button
        type="submit"
        className="min-h-14 rounded-md border border-foreground px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        Sair
      </button>
    </form>
  );
}
