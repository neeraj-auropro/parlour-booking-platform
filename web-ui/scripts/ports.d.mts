// Types for ports.mjs (used by playwright.config.ts, vite.config.ts, e2e and rules tests).
export interface Ports {
  firestore: number
  auth: number
  hub: number
  logging: number
  websocket: number
  e2e: number
  speed: number
  install: number
  dev: number
  preview: number
}
export interface FirebaseJson {
  emulators?: Record<string, unknown>
  [key: string]: unknown
}

export declare const DEFAULT_PORTS: Readonly<Ports>
export declare const SLOT: number
export declare const AUTO_FIRST: number
export declare const AUTO_SLOTS: number
export declare function parseBase(value: string | undefined): number | undefined
export declare function portsFor(base: number | undefined): Ports
export declare function ports(env?: Record<string, string | undefined>): Ports
export declare function hashSlot(dir: string): number
export declare function isFree(port: number): Promise<boolean>
export declare function stableBase(dir: string, free?: (port: number) => Promise<boolean>): Promise<number>
export interface DevServer {
  server?: { port: number; strictPort: boolean }
  preview?: { port: number; strictPort: boolean }
  env: Record<string, string>
}
export declare function devServer(command: string, env?: Record<string, string | undefined>): DevServer
export declare function emulatorConfig(firebaseJson: FirebaseJson, p: Ports): FirebaseJson
