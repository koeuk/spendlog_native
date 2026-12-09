import { createExpenseDraftHandler } from './handler.js';

Deno.serve(createExpenseDraftHandler({ env: (name: string) => Deno.env.get(name) }));
