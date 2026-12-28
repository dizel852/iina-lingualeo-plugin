import type { createLoginPrompt } from "./login-window";
import type { createLinguaLeoClient } from "@/lingualeo/client";

export function createLinguaLeoSession(
  client: ReturnType<typeof createLinguaLeoClient>,
  prompt: ReturnType<typeof createLoginPrompt>,
  reportUnavailable?: () => void
) {
  let generation = 0;
  return {
    session: () => client.session().state,
    restore: client.restore,
    async signIn() {
      const attempt = ++generation;
      const credentials = await prompt.request();

      if (credentials && generation === attempt) {
        await client.authenticate(
          credentials.email,
          credentials.password,
          credentials.remember
        );
        if (credentials.remember) reportUnavailable?.();
      }
    },
    signOut(mode?: "release") {
      generation += 1;
      prompt.cancel();
      if (mode === "release") client.release();
      else return client.signOut();
    },
    add: client.add,
    lookup: (expression: string) =>
      client.lookup(expression, { source: "en", target: "ru" })
  };
}
