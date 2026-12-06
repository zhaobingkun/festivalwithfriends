import { WorkerEntrypoint } from "cloudflare:workers";
import type { TrustedSite } from "@festival/shared/routing";
import { api } from "./app";
import type { ApiBindings } from "./http";
import { runScheduledCleanup } from "./scheduled";

export default class ApiWorker extends WorkerEntrypoint<ApiBindings> {
  fetch() {
    return new Response("Not Found", { status: 404 });
  }

  async route(request: Request, trustedSite: TrustedSite) {
    return api.fetch(request, { ...this.env, trustedSite }, this.ctx);
  }

  async scheduled(controller: ScheduledController) {
    const now = Number.isFinite(controller.scheduledTime) ? Math.floor(controller.scheduledTime / 1000) : Math.floor(Date.now() / 1000);
    await runScheduledCleanup(this.env, now);
  }
}
