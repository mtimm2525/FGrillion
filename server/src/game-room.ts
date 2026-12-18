import { DurableObject } from 'cloudflare:workers';
import { parseClientMessage, type ServerMessage } from '@fgrillion/shared';
import { handleContent } from './content-handler.ts';

/**
 * One instance per game. Holds the uploaded content and the connected screens.
 * Uses the WebSocket hibernation API, so an idle room costs nothing.
 */
export class GameRoom extends DurableObject<Env> {
  override async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname.endsWith('/content')) {
      return handleContent(request, {
        storage: this.ctx.storage,
        adminPin: this.env.ADMIN_PIN,
        now: () => Date.now(),
      });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    this.broadcastPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const msg = typeof message === 'string' ? parseClientMessage(message) : null;
    if (!msg) return this.send(ws, { type: 'error', message: 'unrecognized message' });
    if (msg.type === 'ping') this.send(ws, { type: 'pong' });
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    // Complete the close handshake. The client's code may be a reserved one
    // (e.g. 1005 "no status") that can't be sent back, so always reply 1000.
    try {
      ws.close(1000, 'bye');
    } catch {
      // already closed
    }
    this.broadcastPresence(ws);
  }

  /** Tell every open screen how many are connected, not counting `leaving`. */
  private broadcastPresence(leaving?: WebSocket): void {
    const open = this.ctx.getWebSockets().filter((s) => s !== leaving && s.readyState === WebSocket.OPEN);
    for (const s of open) this.send(s, { type: 'presence', connected: open.length });
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket already gone; presence will catch up on the next close event
    }
  }
}
