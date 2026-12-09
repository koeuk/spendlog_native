import { createChatHandler } from './handler.js';

Deno.serve(createChatHandler({ env: (name: string) => Deno.env.get(name) }));
