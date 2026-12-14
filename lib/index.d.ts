import { Config } from './config.js';
import type { RelayConfig } from './config.js';
import type { RelayContext } from './dsh-context.js';
export { Config };
export declare const name = "session-relay";
export declare const inject: string[];
export declare function apply(ctx: RelayContext, config?: RelayConfig): void;
