import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../server/routers/_app";

export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type Me = RouterOutputs["auth"]["me"];
export type TaskItem = RouterOutputs["tasks"]["list"][number];
export type TaskDetail = RouterOutputs["tasks"]["get"];
export type Person = RouterOutputs["people"]["list"]["people"][number];
export type TeamBoard = RouterOutputs["scoreboard"]["team"];
export type OrgBoard = RouterOutputs["scoreboard"]["org"];
export type Health = "green" | "amber" | "red" | "neutral";
export type TaskStatus = TaskItem["status"];
