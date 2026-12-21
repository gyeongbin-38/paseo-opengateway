import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const statusRpc = defineRpc({ name: "status", input: z.object({}), output: z.object({ configured: z.boolean(), windows: z.boolean(), openCode: z.boolean(), message: z.string(), count: z.number().optional() }) });
export const saveRpc = defineRpc({ name: "save-key", input: z.object({ key: z.string().min(1).max(4096) }), output: z.object({ message: z.string(), count: z.number() }) });
export const deleteRpc = defineRpc({ name: "delete-key", input: z.object({}), output: z.object({ message: z.string() }) });
