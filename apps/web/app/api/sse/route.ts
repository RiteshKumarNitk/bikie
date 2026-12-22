import { getServerSession } from "@/lib/get-session";
import { RealtimeService, SOSService } from "@bikie/services";
import type { SOSAlertDTO } from "@bikie/types";

const DRAIN_INTERVAL_MS = 2000;
const HEARTBEAT_INTERVAL_MS = 30000;

export async function GET() {
  const session = await getServerSession();
  if (!session) return new Response("Unauthorized", { status: 401 });

  const userId = session.user.id;
  const isAdmin = session.user.role === "ADMIN";
  let drainInterval: ReturnType<typeof setInterval> | null = null;
  let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const emit = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          if (drainInterval) clearInterval(drainInterval);
          if (heartbeatInterval) clearInterval(heartbeatInterval);
        }
      };

      let globalCursor = await RealtimeService.getBroadcastCursor("global");
      let adminCursor = isAdmin ? await RealtimeService.getBroadcastCursor("admin") : 0;

      emit("connected", {});

      drainInterval = setInterval(async () => {
        const inboxEvents = await RealtimeService.drainInbox(userId);
        const global = await RealtimeService.drainBroadcastSince("global", globalCursor);
        globalCursor = global.cursor;
        let adminEvents: typeof global.events = [];
        if (isAdmin) {
          const admin = await RealtimeService.drainBroadcastSince("admin", adminCursor);
          adminCursor = admin.cursor;
          adminEvents = admin.events;
        }
        for (const { event, data } of [...inboxEvents, ...global.events, ...adminEvents]) {
          // ADR-045 — the `global` broadcast channel is fanned out to every authenticated
          // connection (any Rider/Service Provider with the Chat screen open included, not just
          // admins watching the SOS feed), so a raw `sos_alert` payload must be redacted
          // per-viewer here, the same rule the REST endpoints already enforce.
          const payload =
            event === "sos_alert"
              ? SOSService.redactAlertForRealtimeViewer(data as SOSAlertDTO, { userId, isAdmin })
              : data;
          emit(event, payload);
        }
      }, DRAIN_INTERVAL_MS);

      heartbeatInterval = setInterval(() => emit("heartbeat", {}), HEARTBEAT_INTERVAL_MS);
    },
    cancel() {
      if (drainInterval) clearInterval(drainInterval);
      if (heartbeatInterval) clearInterval(heartbeatInterval);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
