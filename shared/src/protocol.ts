import { z } from 'zod';
import type { GameView } from './game.ts';

/** Messages a phone or the TV sends to the game room. */
export const ClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping') }),
  /** Join with a name, or rejoin with the token from an earlier join. */
  z.object({
    type: z.literal('join'),
    name: z.string().max(40).optional(),
    token: z.string().max(64).optional(),
  }),
  /** Become the TV: the admin PIN, or the host token from an earlier login. */
  z.object({
    type: z.literal('host'),
    pin: z.string().max(40).optional(),
    hostToken: z.string().max(64).optional(),
  }),
  z.object({ type: z.literal('answer'), text: z.string().max(200) }),
  z.object({
    type: z.literal('control'),
    action: z.enum(['advance', 'close', 'reset', 'kick']),
    playerId: z.string().max(64).optional(),
  }),
  /** The host's call on an off-list answer waiting for review (see `review` in game.ts). */
  z.object({
    type: z.literal('review'),
    key: z.string().max(200),
    decision: z.enum(['accept', 'reject', 'merge']),
    /** For merge: an index into the prompt's list... */
    group: z.number().int().min(0).max(1000).optional(),
    /** ...or another waiting answer's key. */
    into: z.string().max(200).optional(),
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

/** Messages the game room sends. `state` is the only one that changes the screen. */
export const ServerMessage = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('state'),
    view: z.custom<GameView>((v) => typeof v === 'object' && v !== null),
  }),
  z.object({ type: z.literal('hosted'), hostToken: z.string() }),
  z.object({ type: z.literal('pong') }),
  /** `code` is machine-readable for errors the client reacts to (e.g. 'unknown-token'). */
  z.object({ type: z.literal('error'), message: z.string(), code: z.string().optional() }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;

/** Parse untrusted text from a socket; returns null instead of throwing. */
export function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const result = ClientMessage.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const result = ServerMessage.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
