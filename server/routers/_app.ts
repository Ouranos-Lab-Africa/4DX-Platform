import { router } from "../trpc";
import { authRouter } from "./auth";
import { homeRouter } from "./home";
import { tasksRouter } from "./tasks";
import { goalsRouter } from "./goals";
import { scoreboardRouter } from "./scoreboard";
import { meetingsRouter } from "./meetings";
import { teamsRouter } from "./teams";
import { peopleRouter } from "./people";
import { adminRouter } from "./admin";
import { connectionsRouter } from "./connections";
import { searchRouter } from "./search";
import { notificationsRouter } from "./notifications";

export const appRouter = router({
  auth: authRouter,
  home: homeRouter,
  tasks: tasksRouter,
  goals: goalsRouter,
  scoreboard: scoreboardRouter,
  meetings: meetingsRouter,
  teams: teamsRouter,
  people: peopleRouter,
  admin: adminRouter,
  connections: connectionsRouter,
  notifications: notificationsRouter,
  search: searchRouter,
});

export type AppRouter = typeof appRouter;
