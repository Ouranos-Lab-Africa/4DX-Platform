/**
 * Walkthroughs behind the Help button, one per page and one per main dialog.
 * Keep them short: if a screen needs a long tour, fix the screen.
 *
 * `target` is the data-tour name of the thing being explained. If it isn't on
 * screen the step is skipped, unless there is `absent` text to show instead.
 * `show` hides a step from people it doesn't concern.
 */
import type { Me } from "../types";

export type TourStep = {
  target?: string;
  title: string;
  body: string | ((me: Me) => string);
  /** A concrete example, shown in its own box. */
  example?: string;
  absent?: string;
  show?: (me: Me) => boolean;
};

export type Tour = { title: string; steps: TourStep[] };

const leader = (me: Me) => me.isOrgLeader;
const manager = (me: Me) => me.managesATeam;
const givesTasks = (me: Me) => me.isOrgLeader || me.managesATeam;

export const TOURS = {
  home: {
    title: "Tasks",
    steps: [
      { target: "checklist", title: "Setting up", body: "The next thing to do to get going. Press “Do this now” and it takes you there. This box disappears once everything is set up." },
      {
        target: "needs-you",
        title: "Waiting for you",
        body: (me) => `Someone needs you before they can carry on.${me.managesATeam ? "\nApprove or decline a task another team wants to give your people." : ""}\nReply to someone who's stuck, and press “Sorted” when you've helped.\nOnce a week you may be asked if a goal's number is still right.`,
      },
      {
        target: "numbers",
        title: "This week's targets",
        body: (me) =>
          `${me.isOrgLeader ? "What the whole company" : me.leadsATeam ? "What your team" : "What you"} should get done by Friday. They fill up by themselves as tasks are finished, and start again every Monday.\nClick one to see the tasks behind it.${me.isOrgLeader ? "" : "\nThe + is for work you did that was never on your list."}`,
        example: "“1 of 9 demos”: one is done, and nine is the target.",
      },
      { target: "my-tasks", title: "Your tasks", body: "The most urgent are at the top. Click the circle when you've finished one.\nClick its name to read it, comment, or say you're stuck." },
      { target: "quick-add", title: "Add a task", body: "Type it and press Enter. “More options” lets you add a date or instructions." },
      {
        target: "task-views",
        title: "Other people's tasks",
        body: (me) => `Mine: your own tasks.\n${me.isOrgLeader ? "Everyone: the whole company, a team or one person." : "My team: everyone on your team, or one person."}\nI gave out: tasks you gave to others, so you can follow up.`,
        show: givesTasks,
      },
      { target: "task-filter", title: "Narrow it down", body: "Pick a team or a person. “Stuck” shows only the tasks that need unblocking.", show: givesTasks },
      { target: "new-task", title: "New task", body: (me) => (givesTasks(me) ? "Give someone a task, or add one for yourself. It's on every page." : "Add a task for yourself. It's on every page.") },
    ],
  },

  scoreboardTeam: {
    title: "Team progress",
    steps: [
      { target: "goal", title: "The goal", body: "The one result the team is working toward. The bar shows how far you've got.\nOn track: where you should be by today.\nBehind: not quite. Amber is a little behind, red is a lot.", absent: "The team has no goal yet. Your Team Lead or Deputy sets one, once the MD has set a company goal." },
      { target: "goal", title: "How the number moves", body: "When someone gets a real result it moves by itself, then you're asked if that's right. Some numbers, like retention, are confirmed by one person each week.\nClick the number to see what moved it and what's in the works. The three dots let you change how it moves, correct it, add a weekly target or close the goal.", show: manager },
      { target: "lead-measures", title: "This week's targets", body: "What the team does every week to reach the goal. Finished tasks fill these up.\nClick one to see who did what.", example: "You can't make a client sign, but you can do nine demos a week." },
      { target: "people-table", title: "People", body: (me) => `Whoever is furthest behind is at the top. Click a name to see their week${givesTasks(me) ? " and open their tasks" : ""}.` },
      { target: "board-scope", title: "Look back, or elsewhere", body: (me) => (me.leadsATeam || me.isOrgLeader || me.isAdmin || me.teams.length > 1 ? "See last week, another team or the whole company." : "See how last week finished.") },
    ],
  },

  scoreboardCompany: {
    title: "Company progress",
    steps: [
      { target: "goal", title: "The company goal", body: "The bar shows how far the company has got.\nOn track: where you should be by today.\nBehind: not quite. Amber is a little behind, red is a lot.", absent: "There's no company goal yet. The MD or MD Assistant sets one to three, and each team's goal then helps one of them." },
      { target: "goal", title: "How the number moves", body: "When a team gets a real result it moves by itself. The Team Lead is asked if that's right, then the MD. Some numbers, like retention, are confirmed by one person each week.\nClick the number to see what moved it and what's in the works. The three dots let you change how it moves, correct it, add a weekly target or close the goal.", show: leader },
      { target: "lead-measures", title: "This week's targets", body: "What the whole company does every week to reach the goal. Teams' finished tasks fill these up. Click one to see how much each team did." },
      { target: "teams-table", title: "Teams", body: (me) => `Whichever team is furthest behind is at the top. Click one to see why${me.isOrgLeader || me.isAdmin ? ", and to open it" : ""}.` },
      { target: "board-scope", title: "One team, or last week", body: "Pick a team here, or see how last week finished." },
    ],
  },

  team: {
    title: "Team",
    steps: [
      { target: "team-meeting", title: "Your weekly meeting", body: (me) => `“Join call” opens the video call. “Open meeting” shows what to go through together.${givesTasks(me) ? "\nWhoever runs it chooses the day, time and call link." : ""}\nFrom 15 minutes before, a Join button appears on every page.` },
      { target: "team-people", title: "People", body: "Team Lead: sets the goal, gives out work and runs the meeting.\nDeputy: helps the Lead do all of that.\nAn Admin chooses both." },
      { target: "team-add", title: "Add someone", body: "Pick a person and press Add. If they aren't listed, ask an Admin to create their account.", show: (me) => me.managesATeam || me.isAdmin },
    ],
  },

  meeting: {
    title: "Weekly meeting",
    steps: [
      { target: "meeting-start", title: "Start and end", body: "Get on the call, press “Start meeting” and share your screen. Everyone is told to join.\n“End meeting” saves who came and your notes.", show: givesTasks },
      { target: "meeting-guests", title: "Add someone", body: "Bring in anyone from the company for this one meeting. They're told straight away, and you can give them a task under question 3.", show: givesTasks },
      { target: "meeting-steps", title: "Three questions", body: "How are we doing? Look at the goal and targets.\nWho's stuck? Sort it out while everyone is there.\nWhat will we each do? Add each person's one or two tasks for the week." },
    ],
  },

  adminPeople: {
    title: "Admin: People",
    steps: [
      { title: "You set up the company", body: "Starting from nothing? Add people, choose the MD, create teams, then give each team a Lead." },
      { target: "admin-add-person", title: "Add a person", body: "No email is sent, so give them the email and temporary password yourself. They can change the password later." },
      { target: "admin-people", title: "Roles", body: "Member: the normal role, including for Team Leads and Deputies.\nMD: sets company goals and can give anyone a task.\nMD Assistant: the same, except giving the MD tasks.\nAdmin: sets things up, like you.\nThe three dots set a new password or delete an account." },
      { target: "admin-tabs", title: "Teams and Organization", body: "Teams: who leads and who belongs where.\nOrganization: the company's name and timezone." },
    ],
  },

  adminTeams: {
    title: "Admin: Teams",
    steps: [
      { target: "admin-new-team", title: "Create a team", body: "Give it a name and choose a Team Lead. The Deputy is optional." },
      { target: "admin-team-cards", title: "Manage a team", body: "Add or remove people, change the Lead or Deputy, or put the team away. A new Lead replaces the old one, who becomes a Member." },
    ],
  },

  adminOrg: {
    title: "Admin: Organization",
    steps: [{ target: "admin-org", title: "Name and timezone", body: "Weekly targets start again at midnight on Monday in this timezone, and meeting times use it." }],
  },

  settings: {
    title: "Account settings",
    steps: [
      { target: "settings-you", title: "Your details", body: "If anything is wrong, ask an Admin to change it." },
      { target: "settings-password", title: "Change your password", body: "Do this if you were given a temporary one. It needs at least 8 characters." },
    ],
  },

  guide: {
    title: "How 4DX works",
    steps: [
      { target: "guide-idea", title: "Start here", body: "The whole idea in four lines." },
      { target: "guide-howto", title: "How do I…?", body: "Click a question for the steps. “Show me” takes you there." },
    ],
  },

  // ─── Dialogs ─────────────────────────────────────────────────────────────

  newTask: {
    title: "New task",
    steps: [
      { target: "nt-title", title: "What", body: "The only thing you have to fill in. Say what has to happen.", example: "“Call the 5 trade fair leads”, not “Leads”." },
      {
        target: "nt-assign",
        title: "Who",
        body: (me) => (me.isOrgLeader ? "Anyone in the company. To hand something to a whole team, give it to the Team Lead." : me.leadsATeam ? "Your own team gets it straight away. For someone on another team, their Lead or Deputy approves it first." : "Anyone on your team except the Team Lead."),
        show: givesTasks,
      },
      { target: "nt-deadline", title: "When", body: "Optional. It shows as late from the day after." },
      { target: "nt-more", title: "Extras", body: "Instructions: details and links.\nCount toward a weekly target: finishing the task moves it.\nA result for a goal: for wins like a signed client. It can stay open for months, and someone is asked to confirm it." },
    ],
  },

  taskDrawer: {
    title: "Inside a task",
    steps: [
      { target: "td-status", title: "Done, or stuck", body: "Press Done when it's finished. For a result, like signing a client, you're asked if it really happened.\nPress “I'm stuck” to ask anyone in the company for help. They're told straight away and can reply here." },
      { target: "td-split", title: "Too big?", body: (me) => (givesTasks(me) ? "Break it into smaller tasks and give them to different people. This one finishes by itself when they're all done." : "Break it into smaller steps. This one finishes by itself when they're all done.") },
      { target: "td-comments", title: "Comments", body: "Ask or answer here, so it stays with the task." },
    ],
  },

  goalForm: {
    title: "Setting a goal",
    steps: [
      { target: "gf-title", title: "The result you want", body: "Name the result, not the work.", example: "“Sign new corporate clients”, not “Do more sales calls”." },
      { target: "gf-numbers", title: "From, to", body: "Where you are today, where you want to be, and what you're counting. It works going down too, such as complaints from 30 to 5." },
      { target: "gf-source", title: "How it moves", body: "Let it move by itself whenever you can. Choose “Someone confirms it” for numbers tasks can't tell you, like a percentage." },
      { target: "gf-sentence", title: "Check it", body: "It should read like something you could clearly win or lose." },
    ],
  },

  lmForm: {
    title: "Adding a weekly target",
    steps: [
      { target: "lf-name", title: "What will people do?", body: "Something they can simply decide to do.", example: "Good: “15 prospect calls”. Not good: “close 3 deals”, because the client decides that." },
      { target: "lf-target", title: "How many", body: "Per person gives everyone their own target. For the whole team means they share one." },
      { target: "lf-feeds", title: "Count it for the company too", body: "If the company has a matching target, pick it. Your team's work is then added there by itself." },
    ],
  },
} satisfies Record<string, Tour>;

export type TourKey = keyof typeof TOURS;

export function stepsFor(key: TourKey, me: Me): TourStep[] {
  const steps: TourStep[] = TOURS[key].steps;
  return steps.filter((s) => !s.show || s.show(me));
}
