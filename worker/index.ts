import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    // Static assets keep their generated cache headers. Protect documents, RSC
    // navigations and API responses, including redirects that change a session.
    const type = response.headers.get("content-type") ?? "";
    const isPage = type.includes("text/html") || type.includes("text/x-component");
    const isApi = new URL(request.url).pathname.startsWith("/api/");
    if (!isPage && !isApi && !(response.status >= 300 && response.status < 400)) return response;

    const protectedResponse = new Response(response.body, response);
    protectedResponse.headers.set("Cache-Control", "private, no-store");
    protectedResponse.headers.set("X-Content-Type-Options", "nosniff");
    protectedResponse.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    protectedResponse.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (isPage) protectedResponse.headers.set("Content-Security-Policy",
      "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");
    return protectedResponse;
  },
};

export default worker;
