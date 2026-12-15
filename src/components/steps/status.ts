import { z } from "zod";

/** Progress states shared by `step` and `milestone`. */
export const STATUS = z.enum(["todo", "doing", "done", "blocked", "skipped"]);
export type Status = z.output<typeof STATUS>;

export const STATUS_LABELS: Record<Status, string> = {
  todo: "To do",
  doing: "In progress",
  done: "Done",
  blocked: "Blocked",
  skipped: "Skipped",
};
