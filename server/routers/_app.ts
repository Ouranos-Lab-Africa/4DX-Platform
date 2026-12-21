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
import { notificationsRouter } from "./notifications";
import { invitesRouter } from "./invites";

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
  notifications: notificationsRouter,
  invites: invitesRouter,
});

export type AppRouter = typeof appRouter;
