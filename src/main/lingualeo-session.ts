import type { createLinguaLeoClient } from "../lingualeo/client";
import type { createLoginPrompt } from "./login-window";

export function createLinguaLeoSession(
  client: ReturnType<typeof createLinguaLeoClient>,
  prompt: ReturnType<typeof createLoginPrompt>
) {
  let generation = 0;
  return {
    session: () => client.session().state,
    async signIn() {
      const attempt = ++generation;
      const credentials = await prompt.request();

      if (credentials && generation === attempt) {
        await client.authenticate(credentials.email, credentials.password);
      }
    },
    signOut() {
      generation += 1;
      prompt.cancel();
      client.signOut();
    },
    add: client.add,
    lookup: (expression: string) =>
      client.lookup(expression, { source: "en", target: "ru" })
  };
}
