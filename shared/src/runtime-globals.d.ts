// The Web APIs shared/ relies on. Browsers, Workers and Node 22 all provide them;
// declaring just these keeps shared/ from depending on DOM or Node typings.
// Only shared's own tsconfig sees this file: server and web use their real typings.
declare class TextEncoder {
  encode(input?: string): Uint8Array;
}
declare const crypto: {
  subtle: { digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer> };
};
