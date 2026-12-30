/**
 * Walkthroughs behind the Help button, one per page and one per main dialog.
 * Keep them short: if a screen needs a long tour, fix the screen.
 *
 * Written for someone who has never heard of 4DX. Short sentences, everyday
 * words, one idea at a time. Say what a thing is before what to do with it, and
 * use the names that are on the buttons. tests/words.test.ts checks how hard it is to read.
 *
 * `target` is the data-tour name of the thing being explained. If it isn't on
 * screen the step is skipped, unless there is `absent` text to show instead.
 * `show` hides a step from people it doesn't concern.
 */
import type { Me } from "../types";
import type { LessonKey } from "./lessons";

export type TourStep = {
  target?: string;
  title: string;
  body: string | ((me: Me) => string);
  /** A concrete example, shown in its own box. */
  example?: string;
  absent?: string;
  /** The lesson video about this. */
  watch?: LessonKey | ((me: Me) => LessonKey);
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
      { title: "This is your Tasks page", watch: "look", body: "A task is one job to do. This page shows your jobs.\nStart here every morning." },
      { target: "checklist", title: "First things first", body: "4DX needs a few things before it can work. Do them one at a time.\nPress “Do this now”. It takes you to the right place." },
      {
        target: "needs-you",
        title: "Someone is waiting for you", watch: "help",
        body: (me) =>
          `A yellow box means someone can't go on until you answer.${me.managesATeam || me.isOrgLeader ? "\nSome boxes ask, “Is that right?” A number went up. Press Yes if it's true. Press No if it isn't." : ""}\nSome boxes ask for help. Help them, then press “Sorted”.`,
      },
      {
        target: "numbers",
        title: "This week's targets", watch: "extra",
        body: (me) => `A target is how much ${me.isOrgLeader ? "the company" : me.leadsATeam ? "your team" : "you"} should do this week.\nWhen a task is done, the bar fills up by itself.\nGreen is good. Yellow is a bit behind. Red is far behind.\nEvery Monday it starts again from zero.`,
        example: "“4 of 15 devices” means 4 devices are done. The target is 15.",
      },
      { target: "my-tasks", title: "Your list", watch: "finish", body: "Do the one at the top first. It's the most urgent.\nDone? Press the circle next to it.\nWant to read more? Press its name." },
      { target: "quick-add", title: "Add your own task", watch: "add", body: "Type what you need to do. Then press Enter. That's it." },
      {
        target: "task-views",
        title: "See other people's tasks", watch: "late",
        body: (me) => `Mine: your own tasks.\n${me.isOrgLeader ? "Everyone: all the tasks in the company." : "My team: all the tasks in your team."} A red number means some are late or stuck.\nI gave out: tasks you gave to other people.`,
        show: givesTasks,
      },
      { target: "task-filter", title: "Pick who to look at", watch: "late", body: "Choose a team or one person.\nPress “Stuck” to see who can't go on without help.", show: givesTasks },
      { target: "new-task", title: "Make a new task", watch: (me) => (givesTasks(me) ? "give" : "add"), body: (me) => (givesTasks(me) ? "Press this to give someone a job. You can give one to yourself too." : "Press this to add a job for yourself.") },
      { target: "search", title: "Find anything", watch: "find", body: "Type a word. It finds tasks, people, goals, teams, messages and settings.\nNot sure how to spell it? Get close, and it still finds it." },
      { target: "bell", title: "The bell", watch: "bell", body: "The bell tells you when something happens. Press a message to see what it's about. The number is what you haven't seen yet.\nOn work days you also get one short message in the morning. It lists what to do that day." },
    ],
  },

  scoreboardTeam: {
    title: "Progress",
    steps: [
      { title: "This is the Progress page", watch: "progress", body: "It answers one question: are we winning?" },
      { target: "goal", title: "The goal", watch: "goal", body: "This is the big thing your team wants. The bar shows how close you are.\nOn track: you're where you should be today.\nBehind: you're not there yet.", example: "“3 of 8 steps” means 3 big steps are done. There are 8.", absent: "Your team has no goal yet. Your Team Lead will set one." },
      { target: "goal", title: "How the number goes up", watch: "check", body: "Someone gets a result, or finishes a big step. The number goes up by itself.\nThen 4DX asks you, “Is that right?” You say Yes or No.\nPress the number to see who moved it.", show: manager },
      { target: "lead-measures", title: "This week's targets", watch: "target", body: "These are the small things you do every week. They help you reach the goal.\nPress one to see who did what.", example: "You can't wake up fit. But you can do 20 push-ups a day." },
      { target: "people-table", title: "Who needs help", watch: "progress", body: (me) => `The person furthest behind is at the top.${givesTasks(me) ? " Press a name to see their week and their tasks." : " Press a name to see their week."}` },
      { target: "board-scope", title: "Look somewhere else", body: (me) => (me.leadsATeam || me.isOrgLeader || me.isAdmin || me.teams.length > 1 ? "Here you can pick another team, or see last week." : "Press “Last week” to see how last week ended.") },
    ],
  },

  scoreboardCompany: {
    title: "Company progress",
    steps: [
      { title: "This is the Progress page", watch: "progress", body: "It answers one question: is the company winning?" },
      { target: "goal", title: "The company goal", watch: "goal", body: "This is the big thing the whole company wants. The bar shows how close you are.\nOn track: you're where you should be today.\nBehind: you're not there yet.", absent: "There is no company goal yet. The MD sets it. After that, each team sets its own goal to help." },
      { target: "goal", title: "How the number goes up", watch: "check", body: "A team gets a result, or finishes a big step. The number goes up by itself.\nThe Team Lead is asked, “Is that right?” After that, the MD is asked too.\nPress the number to see who moved it.", show: leader },
      { target: "lead-measures", title: "This week's targets", watch: "target", body: "These are the small things everyone does each week to reach the goal.\nPress one to see how much each team did." },
      { target: "teams-table", title: "Which team needs help", watch: "progress", body: (me) => `The team furthest behind is at the top.${me.isOrgLeader || me.isAdmin ? " Press it to see why, and to open it." : " Press it to see why."}` },
      { target: "board-scope", title: "Look somewhere else", body: "Here you can pick one team, or see last week." },
    ],
  },

  team: {
    title: "Team",
    steps: [
      { title: "This is the Team page", body: "Here you see who is in your team, and when you meet." },
      { target: "team-tabs", title: "Your team, or everyone", watch: "people", body: "Press “People” to see everyone in the company." },
      { target: "team-meeting", title: "Your weekly meeting", watch: "meeting", body: (me) => `Once a week the team has a short call.\nPress “Join call” to go to the video call.\nPress “Open meeting” to see what to talk about.${givesTasks(me) ? "\nYou can also change the day and the time here." : ""}` },
      { target: "team-people", title: "Who does what", watch: "team", body: "Team Lead: runs the team, sets the goal and gives out tasks.\nDeputy: helps the Team Lead do that.\nEveryone else is a Member." },
      { target: "team-add", title: "Add someone", watch: "addmember", body: "Pick a name, then press Add.\nCan't find the name? Ask an Admin to add that person to 4DX first.", show: (me) => me.managesATeam || me.isAdmin },
    ],
  },

  meeting: {
    title: "Weekly meeting",
    steps: [
      { title: "This is your meeting page", body: "It helps the team have a short, useful talk. Follow it from top to bottom." },
      { target: "meeting-start", title: "Start and end", watch: "meeting", body: "First, get on the call. Then press “Start meeting”. Everyone gets a message to join.\nWhen you finish, press “End meeting”. It saves who came, and your notes.", show: givesTasks },
      { target: "meeting-guests", title: "Bring someone in", watch: "guest", body: "You can add anyone in the company, just for this meeting. They get a message right away.", show: givesTasks },
      { target: "meeting-steps", title: "Three questions", watch: "meeting", body: "Ask them in this order.\nOne: how are we doing? Look at the goal.\nTwo: who is stuck? Help them now.\nThree: what will we each do? Add one or two tasks for each person." },
    ],
  },

  people: {
    title: "People",
    steps: [
      { title: "This is the People page", body: "It shows everyone in the company. You can see their role, their team and their email." },
      { target: "people-find", title: "Find someone", watch: "people", body: "Type a name, a team or a role. You can sort the list too." },
      { target: "people-list", title: "Press a name", watch: "people", body: "You see what you can do together. You can send an email, or ask them for help with a task." },
    ],
  },

  adminPeople: {
    title: "Admin: People",
    steps: [
      { title: "You set up 4DX", body: "Do it in this order.\nOne: add the people.\nTwo: choose who is the MD.\nThree: make the teams.\nFour: give each team a Team Lead." },
      { target: "admin-add-person", title: "Add a person", watch: "person", body: "Type their name and email. Make up a first password.\n4DX does not email them. Tell them the email and password yourself." },
      { target: "people-find", title: "Find someone", watch: "sortpeople", body: "Type anything: a name, an email, a role, a team or a date.\nPress a word at the top of the list to sort by it." },
      { target: "admin-people", title: "What each person can do", watch: "role", body: "Member: does tasks. Team Leads and Deputies are Members too.\nMD: the boss. Sets the company goal and can give anyone a task.\nMD Assistant: helps the MD.\nAdmin: sets things up, like you." },
      { target: "admin-people", title: "When someone leaves", watch: "leaves", body: "Press the three dots by their name. Then press “Switch account off”.\nThey can't sign in any more. You pick who takes over their tasks." },
      { target: "admin-tabs", title: "More to set up", watch: "team", body: "Teams: make teams and choose who leads them.\nOrganization: the company name and time zone." },
    ],
  },

  adminTeams: {
    title: "Admin: Teams",
    steps: [
      { target: "admin-new-team", title: "Make a team", watch: "team", body: "Give it a name. Choose a Team Lead. You can add a Deputy later." },
      { target: "admin-team-cards", title: "Change a team", watch: "team", body: "Press a team to add people, or to change who leads it.\nEach team has one Team Lead. If you choose a new one, the old one becomes a Member." },
    ],
  },

  adminOrg: {
    title: "Admin: Organization",
    steps: [{ target: "admin-org", title: "Name and time zone", watch: "org", body: "The time zone matters. It decides when a new week starts, and when meetings begin." }],
  },

  adminConnections: {
    title: "Admin: Connections",
    steps: [
      { target: "connect-outlook", title: "Email", body: "Link a mailbox here. Then 4DX can send emails from it.\nStart with Gmail if Outlook isn't ready. You can switch later." },
      { target: "connect-keys", title: "Let another app in", body: "A key is like a password for an app. With it, your CRM can add tasks here.\nDon't need it any more? Remove the key.", example: "A deal is won in the CRM. The goal here goes up by 1." },
      { target: "connect-apps", title: "Tell another app", body: "4DX can send news to other apps. You pick what they hear about.\nPress “Test” to see if it gets there." },
    ],
  },

  settings: {
    title: "Account settings",
    steps: [
      { target: "settings-you", title: "About you", body: "Is something wrong here? Ask an Admin to fix it." },
      { target: "settings-theme", title: "Light or dark", watch: "theme", body: "Pick how 4DX looks. Dark is easy on the eyes at night." },
      { target: "settings-password", title: "Change your password", watch: "newpass", body: "Did someone give you a password? Change it to one only you know. It needs 8 letters or more." },
    ],
  },

  guide: {
    title: "How 4DX works",
    steps: [
      { target: "guide-search", title: "Ask a question", body: "Type one word, like “late” or “password”. You'll see all we have on it." },
      { target: "guide-practice", title: "Practice first", body: "Press the buttons on a pretend screen. Nothing is real, so you can't break anything." },
      { target: "guide-idea", title: "How it works", body: "The whole of 4DX, in four small parts." },
      { target: "guide-week", title: "What you do", body: "What to do each day and each week. Pick a role to see what other people do." },
      { target: "guide-howto", title: "How do I…?", body: "Press a question to see the steps. “Practice this” lets you try it. “Take me there” opens the real page." },
      { target: "guide-signs", title: "Signs and colours", body: "Did you see a sign you don't know? Look it up here." },
      { target: "guide-problems", title: "Something is wrong", body: "Look here first when something doesn't work." },
    ],
  },

  // ─── Dialogs ─────────────────────────────────────────────────────────────

  newTask: {
    title: "New task",
    steps: [
      { target: "nt-title", title: "What needs to be done?", watch: (me) => (givesTasks(me) ? "give" : "add"), body: "Say it so anyone can understand. This is the only box you must fill in.", example: "“Set up the front desk router” is clear. “Router” is not." },
      {
        target: "nt-assign",
        title: "Who will do it?", watch: "give",
        body: (me) =>
          me.isOrgLeader
            ? "Pick anyone. Is it a job for a whole team? Give it to the Team Lead."
            : me.leadsATeam
              ? "Pick someone in your team, and they get it right away.\nYou can pick someone in another team too. Their Team Lead has to say yes first."
              : "Pick anyone in your team, but not the Team Lead.",
        show: givesTasks,
      },
      { target: "nt-deadline", title: "By when?", watch: (me) => (givesTasks(me) ? "give" : "add"), body: "Pick a day. If it isn't done by then, it turns red.\nNo hurry? Leave it at “No date”." },
      { target: "nt-more", title: "Extras", watch: "link", body: "Instructions: write more about the job.\nRepeat: for a job that comes back, like a weekly report. Finish one, and the next one goes on the list.\nCount toward a target or goal: this links the job to your goal. When the job is done, the goal moves." },
    ],
  },

  taskDrawer: {
    title: "Inside a task",
    steps: [
      { target: "td-title", title: "The job", watch: "change", body: "This is what to do. If there is more to know, it's written under the name." },
      { target: "td-status", title: "Tell people how it's going", watch: "stuck", body: "Start: you're working on it.\nDone: you finished it.\nI'm stuck: you can't go on. Pick someone who can help. They get a message right away." },
      { target: "td-split", title: "Is it too big?", watch: "split", body: (me) => `Break it into smaller tasks.${givesTasks(me) ? " You can give them to different people." : ""}\nWhen all the small ones are done, the big one is done too.` },
      { target: "td-comments", title: "Talk about it here", watch: "comment", body: "Ask a question or give an answer. Everyone on this task can see it." },
    ],
  },

  goalForm: {
    title: "Setting a goal",
    steps: [
      { target: "gf-title", title: "What do you want?", watch: "goal", body: "Write what you want to get, not the work you'll do.", example: "“Get the bank online” is a goal. “Set up routers” is work." },
      { target: "gf-kind", title: "A number, or a thing to finish?", watch: "goal", body: "Pick “A number gets there” if you can count it.\nPick “It's finished” if it's done or not done.", example: "“Fix problems in 15 minutes, not 40” is a number. “Get the bank online” is a thing to finish." },
      { target: "gf-numbers", title: "How far is it?", watch: "goal", body: "For a number, write where you are today. Then write where you want to be.\nFor a thing to finish, write the big steps. Put one on each line." },
      { target: "gf-source", title: "How will the number move?", watch: "result", body: "By itself is best. It moves when someone gets a result.\nSome numbers can't do that, like how happy people are. For those, one person types the number each week." },
      { target: "gf-sentence", title: "Read it out loud", body: "Would everyone know if you won or lost? Then it's a good goal." },
    ],
  },

  lmForm: {
    title: "Adding a weekly target",
    steps: [
      { target: "lf-name", title: "What will people do each week?", watch: "target", body: "Pick something people can just decide to do.", example: "“Do 20 push-ups” is good. “Get fit” is not. You can't just decide that." },
      { target: "lf-target", title: "How many?", watch: "target", body: "Per person: each person has their own number.\nWhole team: everyone shares one number." },
      { target: "lf-feeds", title: "Count it for the company too", body: "Does the company have the same target? Pick it here. Your team's work then counts for both." },
    ],
  },
} satisfies Record<string, Tour>;

export type TourKey = keyof typeof TOURS;

export function stepsFor(key: TourKey, me: Me): TourStep[] {
  const steps: TourStep[] = TOURS[key].steps;
  return steps.filter((s) => !s.show || s.show(me));
}
