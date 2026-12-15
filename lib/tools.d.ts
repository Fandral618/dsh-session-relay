import type { CreateDeveloperOptions, CreatedDeveloper } from './developer-provision.js';
import type { RelayService } from './core/relay-service.js';
export declare function createSessionSendTool(service: RelayService): any;
export declare function createSessionRelayPendingTool(service: RelayService): any;
export declare function createSessionRelayCreateDeveloperTool(createDeveloper: (callerSessionId: string, options: CreateDeveloperOptions) => Promise<CreatedDeveloper>): any;
export declare function createSessionWhoamiTool(): any;
