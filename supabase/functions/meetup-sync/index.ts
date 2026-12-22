// The gateway JWT check stays enabled. The separate server-only token is mandatory.
import { createHandler } from "./sync.mjs";
Deno.serve(createHandler({ env: (name: string) => Deno.env.get(name) ?? "" }));
