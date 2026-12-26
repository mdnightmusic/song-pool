/* The front door: only our own pages, only members, and never a word of anyone's song in the log. */
import { DurableObject } from "cloudflare:workers";
import { listener, count } from "./listen.js"; import { door } from "./door.js";
export class Meter extends DurableObject { use(...a) { const kv = this.ctx.storage.kv; return count({ get: k => kv.get(k), put: (k, v) => kv.put(k, v) })(...a); } }
export default { fetch: door(listener({ fetch: (...a) => fetch(...a) })) };
