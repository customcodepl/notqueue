import { cache } from "react";

import { operatorCheck } from "@/server/use-cases";

/** Whether the user is a platform admin, asked once per request. */
export const isOperator = cache((userId: Parameters<typeof operatorCheck>[0]) =>
  operatorCheck(userId),
);
