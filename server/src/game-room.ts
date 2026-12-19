import { DurableObject } from 'cloudflare:workers';
import {
  Content,
  advance,
  closeRound,
  join,
  kick,
  newGame,
  nextDeadline,
  parseClientMessage,
  readyToClose,
  reset,
  review,
  submitAnswer,
  viewFor,
  type ClientMessage,
  type GameState,
  type Result,
  type ServerMessage,
  type Viewer,
} from '@fgrillion/shared';
import example from '../../content/example.ts';
import { handleContent, type StoredContent } from './content-handler.ts';
import { checkPin, freshPinState, type PinState } from './pin-guard.ts';

/** Stored on each socket; survives hibernation. */
type Attachment = Viewer;

const MAX_HOST_TOKENS = 5;

/**
 * One instance per room. Holds the game state, the uploaded content and every
 * connected screen. Game rules live in shared/src/game.ts; this class only
 * persists state, checks who may do what, runs the timer and broadcasts views.
 */
export class GameRoom extends DurableObject<Env> {
  private game: GameState = newGame();
  private hostTokens: string[] = [];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Runs again after every wake from hibernation, before any event is delivered.
    void ctx.blockConcurrencyWhile(async () => {
      this.game = (await ctx.storage.get<GameState>('game')) ?? newGame();
      this.hostTokens = (await ctx.storage.get<string[]>('hostTokens')) ?? [];
    });
  }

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
    server.serializeAttachment({ role: 'guest' } satisfies Attachment);
    this.sendView(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = typeof raw === 'string' ? parseClientMessage(raw) : null;
    if (!msg) return this.send(ws, { type: 'error', message: 'Unrecognized message.' });
    await this.handle(ws, msg);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    // Complete the close handshake. The client's code may be a reserved one
    // (e.g. 1005 "no status") that can't be sent back, so always reply 1000.
    try {
      ws.close(1000, 'bye');
    } catch {
      // already closed
    }
    this.broadcast(ws);
  }

  /** Round timer and last-guess deadlines. */
  override async alarm(): Promise<void> {
    if (this.game.phase !== 'question') return;
    // Closes the round if it's ready; otherwise re-arms and refreshes screens (the host's
    // review list opens when the timer runs out).
    await this.settle();
  }

  /** Close the round if nothing is left to wait for, else schedule the next check. */
  private async settle(): Promise<void> {
    const now = Date.now();
    if (readyToClose(this.game, this.connectedPlayerIds(), now)) return this.apply(closeRound(this.game));
    await this.arm(now);
    this.broadcast();
  }

  private async arm(now = Date.now()): Promise<void> {
    const at = nextDeadline(this.game, now);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  private async handle(ws: WebSocket, msg: ClientMessage): Promise<void> {
    const who = ws.deserializeAttachment() as Attachment;
    switch (msg.type) {
      case 'ping':
        return this.send(ws, { type: 'pong' });

      case 'join': {
        const r = join(this.game, msg, {
          id: crypto.randomUUID(),
          token: crypto.randomUUID(),
          now: Date.now(),
        });
        if (!r.ok) return this.send(ws, errorMessage(r.error));
        ws.serializeAttachment({ role: 'player', playerId: r.value.player.id } satisfies Attachment);
        await this.save(r.value.state);
        return this.broadcast();
      }

      case 'host': {
        if (msg.hostToken && this.hostTokens.includes(msg.hostToken)) {
          ws.serializeAttachment({ role: 'host' } satisfies Attachment);
          return this.sendView(ws);
        }
        if (msg.pin === undefined)
          return this.send(ws, { type: 'error', message: 'Enter the PIN.', code: 'host-token' });
        const guard = (await this.ctx.storage.get<PinState>('pinGuard')) ?? freshPinState();
        const auth = checkPin(this.env.ADMIN_PIN, msg.pin, guard, Date.now());
        await this.ctx.storage.put('pinGuard', auth.state);
        if (!auth.ok) return this.send(ws, { type: 'error', message: capitalize(auth.error) + '.' });
        const hostToken = crypto.randomUUID();
        this.hostTokens = [...this.hostTokens, hostToken].slice(-MAX_HOST_TOKENS);
        await this.ctx.storage.put('hostTokens', this.hostTokens);
        ws.serializeAttachment({ role: 'host' } satisfies Attachment);
        this.send(ws, { type: 'hosted', hostToken });
        return this.sendView(ws);
      }

      case 'answer': {
        if (who.role !== 'player') return this.send(ws, errorMessage('Join the game first.'));
        const r = submitAnswer(this.game, who.playerId, msg.text, Date.now());
        if (!r.ok) return this.send(ws, errorMessage(r.error));
        await this.save(r.value);
        return this.settle();
      }

      case 'review': {
        if (who.role !== 'host') return this.send(ws, errorMessage('Only the host can do that.'));
        const decision =
          msg.decision === 'merge'
            ? msg.group !== undefined
              ? { kind: 'merge' as const, group: msg.group }
              : msg.into !== undefined
                ? { kind: 'merge' as const, into: msg.into }
                : null
            : { kind: msg.decision };
        if (!decision) return this.send(ws, errorMessage('Pick what to merge it with.'));
        const r = review(this.game, msg.key, decision, Date.now());
        if (!r.ok) return this.send(ws, errorMessage(r.error));
        await this.save(r.value);
        return this.settle();
      }

      case 'control': {
        if (who.role !== 'host') return this.send(ws, errorMessage('Only the host can do that.'));
        if (msg.action === 'advance') {
          const fresh = this.game.phase === 'lobby' ? await this.loadContent() : null;
          const r = advance(this.game, Date.now(), () => fresh ?? this.game);
          return this.apply(r, ws);
        }
        if (msg.action === 'close') return this.apply(closeRound(this.game), ws);
        if (msg.action === 'reset') return this.apply({ ok: true, value: reset(this.game) }, ws);
        if (msg.action === 'kick' && msg.playerId) {
          for (const s of this.ctx.getWebSockets()) {
            const a = s.deserializeAttachment() as Attachment;
            if (a.role === 'player' && a.playerId === msg.playerId) {
              s.serializeAttachment({ role: 'guest' } satisfies Attachment);
              this.send(s, { type: 'error', message: 'The host removed you from the game.', code: 'kicked' });
            }
          }
          return this.apply({ ok: true, value: kick(this.game, msg.playerId) }, ws);
        }
        return this.send(ws, errorMessage('Unknown action.'));
      }
    }
  }

  /** Uploaded content if any, else the committed dummy prompts. Read when a game starts. */
  private async loadContent(): Promise<Pick<GameState, 'content' | 'contentSource'>> {
    const uploaded = await this.ctx.storage.get<StoredContent>('content');
    return uploaded
      ? { content: uploaded.content, contentSource: 'uploaded' }
      : { content: Content.parse(example), contentSource: 'example' };
  }

  private async apply(r: Result<GameState>, from?: WebSocket): Promise<void> {
    if (!r.ok) {
      // Errors go to whoever asked; timer-driven errors go to the TV.
      for (const s of from ? [from] : this.hostSockets()) this.send(s, errorMessage(r.error));
      return;
    }
    await this.save(r.value);
    await this.arm();
    this.broadcast();
  }

  private async save(state: GameState): Promise<void> {
    this.game = state;
    await this.ctx.storage.put('game', state);
  }

  private connectedPlayerIds(leaving?: WebSocket): Set<string> {
    const ids = new Set<string>();
    for (const s of this.ctx.getWebSockets()) {
      if (s === leaving || s.readyState !== WebSocket.OPEN) continue;
      const a = s.deserializeAttachment() as Attachment;
      if (a.role === 'player') ids.add(a.playerId);
    }
    return ids;
  }

  private hostSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((s) => (s.deserializeAttachment() as Attachment).role === 'host');
  }

  private broadcast(leaving?: WebSocket): void {
    const connected = this.connectedPlayerIds(leaving);
    const now = Date.now();
    for (const s of this.ctx.getWebSockets()) {
      if (s === leaving || s.readyState !== WebSocket.OPEN) continue;
      this.sendView(s, connected, now);
    }
  }

  private sendView(ws: WebSocket, connected = this.connectedPlayerIds(), now = Date.now()): void {
    const who = ws.deserializeAttachment() as Attachment;
    this.send(ws, { type: 'state', view: viewFor(this.game, who, connected, now) });
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket already gone
    }
  }
}

function errorMessage(error: string): ServerMessage {
  return error === 'unknown-token'
    ? { type: 'error', message: 'Please join again.', code: 'unknown-token' }
    : { type: 'error', message: error };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
