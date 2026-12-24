import fixtures from "../../tests/fixtures/lingualeo.json";
import { createLinguaLeoClient } from "../lingualeo/client";
import { endpoints } from "../lingualeo/transport";
import { createIinaTransport } from "./iina-transport";

export function createDemoSession() {
  // A synthetic native HTTP-shaped port. Nothing in demo mode calls the network.
  const transport = createIinaTransport(
    {
      async post(url, { data }) {
        if (url === endpoints.login)
          return { statusCode: 200, text: JSON.stringify(fixtures.login) };
        const payload = data.data;
        const text: unknown =
          payload &&
          typeof payload === "object" &&
          Object.hasOwn(payload, "text")
            ? Reflect.get(payload, "text")
            : undefined;
        const body =
          typeof text === "string" && /^how are you[?!.]?$/i.test(text)
            ? fixtures.lookup
            : { status: "ok", translate: [] };
        return { statusCode: 200, text: JSON.stringify(body) };
      },
    },
    { blocksRedirects: true, isolatesCookies: true },
  );
  const client = createLinguaLeoClient(transport, () => 1_900_000_000_000);
  return {
    session: () => client.session().state,
    async signIn() {
      await client.authenticate("demo@example.invalid", "synthetic-password");
    },
    signOut: client.signOut,
    lookup: (expression: string) =>
      client.lookup(expression, { source: "en", target: "ru" }),
  };
}
