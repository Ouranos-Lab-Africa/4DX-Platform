/**
 * Walkthroughs behind the Help button, one per page and one per main dialog.
 *
 * `target` is the data-tour name of the thing being explained. If it isn't on
 * screen right now, the step is shown in the middle with the `absent` text, or
 * skipped when there is none. `show` hides a step from people it doesn't
 * concern. Keep the wording in step with docs/PRODUCT_SPEC.md.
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

const COLOURS =
  "Green (On pace): at or close to where you should be by today.\nAmber (Slipping): a little behind.\nRed (Off pace): well behind.\nIt's judged by the day, not the whole week: on Wednesday you're expected to be two-fifths of the way there.";

const COLOURS_BOARD = `${COLOURS}\nFrom Tuesday to Friday, a small black line on the bar marks where you should be by today.`;

export const TOURS = {
  home: {
    title: "My Week",
    steps: [
      {
        title: "This is your starting point",
        body: "My Week shows what you need to do now. It only shows things that concern you. If you open one page a day, open this one.",
      },
      {
        target: "nav",
        title: "The menu",
        body: (me) =>
          me.isOrgLeader
            ? "My Week: your own page.\nTasks: every task in the company.\nScoreboard: are we winning?\nMeeting: runs your weekly leadership call.\nGuide: the full explanation of how everything fits together. On a phone, it's under your initials at the top."
            : "My Week: your own page.\nTasks: the full list of tasks you can see.\nScoreboard: is the team winning?\nMeeting: your weekly team call.\nTeam: who's on your team, and when you meet.\nGuide: the full explanation of how everything fits together. On a phone, it's under your initials at the top.",
      },
      {
        target: "checklist",
        title: "Set-up checklist",
        body: "These are the things to do first, in order. Click a line and it takes you to the right place. Each one ticks itself off, and the whole box disappears when they're all done.",
      },
      {
        target: "approvals",
        title: "Waiting for your approval",
        body: "A lead from another team wants to give one of your people a task. Your person can't see it yet.\nApprove puts it on their list. Decline asks you for a reason and sends it to the lead who asked.",
        absent: "When a lead from another team wants to give one of your people a task, it appears on this page with Approve and Decline buttons. Your person doesn't see the task until you or your team's other manager approves it.",
        show: manager,
      },
      {
        target: "help-requests",
        title: "People asking for your help",
        body: "Someone is stuck and picked you as the person who can help.\n“Open & reply” opens their task, where you can write back in the comments. Press “Mark sorted” when you've dealt with it, and they'll be told.",
        absent: "If someone gets stuck and picks you to help, their request appears on this page in a red-edged box. You can open their task, reply, and mark it sorted.",
      },
      {
        target: "numbers",
        title: "Your numbers this week",
        body: (me) =>
          me.isOrgLeader
            ? "These are the company's lead measures: the weekly actions that push the company goals forward. The number is the whole company's total so far this week, out of the weekly target. Click a number to see exactly which tasks it's made of."
            : me.leadsATeam
              ? "These are your team's lead measures: the weekly actions that push your goal forward. As Team Lead you see the team's total, out of the team's target. Click a number to see exactly which tasks it's made of."
              : "These are your lead measures: the weekly actions that push the team's goal forward. The number is what you've done so far this week, out of your own target. It starts again from zero every Monday. Click a number to see which tasks it's made of.",
        example: "“1 / 9 demos” means one demo done so far, out of a target of nine by the end of the week.",
        absent: "Once lead measures are set up (the weekly actions that push the goal forward), your numbers for the week appear on this page.",
      },
      { target: "numbers", title: "What the colours mean", body: COLOURS },
      {
        target: "log",
        title: "The “+ Log” button",
        body: "You don't need to type numbers in for your tasks: finishing a linked task adds to the number by itself.\nUse “+ Log” only for work you did that never was a task. It counts straight away.",
        example: "You bumped into a client and gave a demo on the spot. Press “+ Log”, enter 1, and it's counted.",
        show: (me) => !me.isOrgLeader,
      },
      {
        target: "my-tasks",
        title: "Your tasks",
        body: "Everything you still have to do, most urgent first: Overdue, This week, Later, then No deadline.\nClick the circle on the left to mark a task done. Click the task's name to open it, read the instructions, change its status, comment or ask for help.",
      },
      {
        target: "quick-add",
        title: "Add something for yourself",
        body: "Type what you need to do and press Enter. That's a task on your own list.\n“More details” opens the full form, with instructions, a deadline and a link to a lead measure.",
      },
      {
        target: "new-task",
        title: "New task",
        body: (me) =>
          me.isOrgLeader || me.managesATeam
            ? "This button is on every page. It's how you give someone a task, or add one for yourself."
            : "This button is on every page. It adds a task to your own list. Only leads, deputies and the MD can give tasks to other people.",
      },
      {
        target: "bell",
        title: "Notifications",
        body: "A red number here means something happened: a new task, a comment, a request for help, or your meeting starting. Click one and it takes you straight there.",
      },
    ],
  },

  tasks: {
    title: "Tasks",
    steps: [
      {
        title: "Every task in one list",
        body: (me) =>
          me.isOrgLeader
            ? "You can see every task in the company here."
            : me.managesATeam
              ? "You can see every task of everyone on your team here, including the ones they made for themselves, plus any task you gave to someone elsewhere."
              : "These are your tasks. Your Team Lead, your Deputy and the MD can see them too. Your teammates can't.",
      },
      {
        target: "task-views",
        title: "Choose what you're looking at",
        body: (me) =>
          me.isOrgLeader
            ? "Mine: your own tasks.\nEveryone: the whole company.\nBy team, By person: pick one to look at.\nBlocked: everything that's stuck, so you can unblock it.\nAssigned by me: tasks you gave out, so you can follow up."
            : `Mine: your own tasks.\nMy team: everyone on your team.\nBy person: pick one person.\nBlocked: everything that's stuck on your team.\nApprovals: tasks other teams want to give your people. The number tells you how many are waiting.\nAssigned by me: tasks you gave out, so you can follow up.`,
        show: givesTasks,
      },
      { target: "task-open-done", title: "Open or Done", body: "Open shows what's still to do. Done shows what's finished, newest first." },
      {
        target: "task-list",
        title: "How to read a task",
        body: "The circle on the left is the status. If the task is yours, click it to mark it done.\nUnder the name you'll see who it came from, when it's due, and any problem.\nThe rising-arrow symbol means it counts toward a lead measure, and by how much. The branching symbol, like “1/2”, means it's split into smaller tasks and one of two is done.",
        example: "“↗ 5 calls” means finishing this task adds 5 to the calls number.",
      },
      {
        title: "What each status means",
        body: "To do: not started.\nIn progress: being worked on.\nBlocked: stuck, usually waiting for someone's help.\nDone: finished.\nAwaiting approval: given to someone on another team, and their lead hasn't agreed yet.\nDeclined: their lead said no, and the reason is shown.\nOnly the person doing a task can change its status.",
      },
      {
        target: "task-list",
        title: "Open a task for everything else",
        body: "Click a task's name to see its instructions, change its status, comment, ask for help or break it into smaller tasks. There's a Help button inside it that explains each part.",
      },
      {
        target: "page-new-task",
        title: "Create a task",
        body: (me) =>
          me.isOrgLeader || me.managesATeam
            ? "Opens the form for giving someone a task. The form has its own Help button that explains every box."
            : "Opens the form for adding a task to your own list. The form has its own Help button that explains every box.",
      },
    ],
  },

  scoreboardTeam: {
    title: "Team scoreboard",
    steps: [
      {
        title: "Are we winning?",
        body: "That's all this page is for. From top to bottom: the goal, the weekly actions that drive it, then how each person is doing.",
      },
      {
        target: "board-scope",
        title: "Choose whose board and which week",
        body: (me) =>
          me.isOrgLeader || me.isAdmin
            ? "Switch between the company and any team. “Last week” shows how last week finished."
            : me.leadsATeam
              ? "Switch between your team and the company. “Last week” shows how last week finished."
              : "“Last week” shows how last week finished.",
      },
      {
        target: "goal",
        title: "The goal",
        body: "Also called a WIG, for Wildly Important Goal. It's the one result the team is chasing, always written as “from here, to there, by this date”.\n“Supports” shows which company goal it helps win.",
        example: "“From 0 clients to 20 clients by 10 July.”",
        absent: "This team hasn't set a goal yet. A goal is the one result the team is chasing, written as “from here, to there, by this date”. The Team Lead or Deputy sets it, once the MD has set a company goal for it to support.",
      },
      {
        target: "goal-progress",
        title: "Where the goal stands",
        body: "The big number is where you are now. The bar shows how far that is toward the target, and the black line shows how far you should be by today.\nOn track: at the line or close to it.\nAt risk: a bit short.\nBehind: well short.",
      },
      {
        target: "goal-actions",
        title: "Keep the goal up to date",
        body: "This number does not move by itself. Press “Update number” whenever the result changes, for example when a new client signs. Doing it before the weekly meeting is a good habit.\nThe pencil edits the goal. The three dots close it as achieved, missed or abandoned.",
        show: (me) => me.managesATeam || me.isOrgLeader,
      },
      {
        target: "lead-measures",
        title: "Lead measures",
        body: "These are the weekly actions that make the goal happen. You can't make a client sign, but you can do 15 calls. That's the difference between a goal and a lead measure.\nThese numbers fill up by themselves as people finish linked tasks.",
        example: "Goal: sign 20 clients. Lead measures: 3 demos and 15 calls per person every week.",
      },
      {
        target: "lm-row",
        title: "Reading one lead measure",
        body: "The numbers are the team's total this week, out of the team's target. A target of 3 per person with 3 people on target makes 9.\nClick the name to see each person's share. Click the number to see the exact tasks behind it.\n“Counts toward company…” means it also adds to one of the company's numbers, automatically.",
      },
      { target: "lead-measures", title: "What the colours mean", body: COLOURS_BOARD },
      {
        target: "lm-add",
        title: "Add a lead measure",
        body: "Keep it to one to three per goal. Pick things people can simply decide to do, and that you believe will move the goal.",
        show: manager,
      },
      {
        target: "people-table",
        title: "Who's on track",
        body: (me) =>
          `One row per person.\nLead measures: what they've done against their own weekly target.\nDone: tasks finished this week.\nOverdue and Blocked: tasks that are late or stuck, in red.\nThe Team Lead has no personal target, so their row is judged on tasks only.${me.managesATeam || me.isOrgLeader ? "\nClick any number to see the tasks behind it." : ""}`,
      },
      {
        target: "add-goal",
        title: "Add another goal",
        body: "A team can have up to three goals at once. One or two is better: the more goals, the less any of them gets done.",
        show: manager,
      },
    ],
  },

  scoreboardCompany: {
    title: "Company scoreboard",
    steps: [
      {
        title: "Is the company winning?",
        body: "The same idea as a team's board, one level up: the company's goals, the weekly actions that drive them, and how every team is doing.",
      },
      { target: "board-scope", title: "Choose whose board and which week", body: "Pick “Company” or a team. “Last week” shows how last week finished." },
      {
        target: "goal",
        title: "A company goal",
        body: "The MD sets up to three. Each one is written as “from here, to there, by this date”. Every team's goal has to support one of these, so everyone pulls the same way.",
        absent: "There's no company goal yet. The MD or MD Assistant sets up to three, and every team's goal then supports one of them. Teams can't set theirs until this is done.",
      },
      {
        target: "goal-progress",
        title: "Where the goal stands",
        body: "The big number is where the company is now. The black line on the bar is where it should be by today.\nOn track: at the line or close to it.\nAt risk: a bit short.\nBehind: well short.",
      },
      {
        target: "goal-actions",
        title: "Keep the goal up to date",
        body: "This number does not move by itself. Press “Update number” when the result changes. The pencil edits the goal. The three dots close it as achieved, missed or abandoned.",
        show: leader,
      },
      {
        target: "lead-measures",
        title: "Company lead measures",
        body: "The weekly actions the whole company is counting. You don't add to these by hand. When someone finishes a task on a team lead measure that's connected to one of these, it's counted here too.\nThe grey labels show how much each team contributed. Click a number or a label to see the tasks.",
        example: "Amaka finishes a demo. Sales goes up by 1, and so does the company's “Product demos delivered”.",
      },
      { target: "lead-measures", title: "What the colours mean", body: COLOURS_BOARD },
      {
        target: "lm-add",
        title: "Add a company lead measure",
        body: "Add one, then ask your leads to connect their team's lead measure to it. That's a setting in their lead measure form.",
        show: leader,
      },
      {
        target: "team-goals",
        title: "Team goals supporting this",
        body: (me) => `Which teams are helping to win this goal, and how far each has got.${me.isOrgLeader || me.isAdmin ? " Click one to open that team's board." : ""}`,
      },
      {
        target: "teams-table",
        title: "All the teams side by side",
        body: (me) =>
          `Goal: whether their goal is on track.\nLead measures hit: how much of their weekly targets they've done so far.\nOverdue and Blocked: late or stuck tasks across the team.\nLast meeting: if this says “Never” or is old, the team isn't meeting.${me.isOrgLeader || me.isAdmin ? "\nClick a row to open that team." : ""}`,
      },
    ],
  },

  meeting: {
    title: "Weekly meeting",
    steps: [
      {
        title: "One short call a week, together",
        body: (me) =>
          me.isOrgLeader
            ? "This page runs your leadership meeting: the MD, the MD Assistant and all the Team Leads. The call itself happens on Google Meet, Zoom or Teams. This page is what you go through on it."
            : "The whole team gets on one call for 20 to 30 minutes. The call itself happens on Google Meet, Zoom or Teams. This page is what you go through on it.",
      },
      {
        target: "meeting-header",
        title: "When it is, and how to join",
        body: (me) =>
          `The day and time, and when the next one is. “Join call” opens your call link.\nFrom 15 minutes before, a black banner with the same button appears on every page for everyone who should be there.${me.leadsATeam ? "\nAs a Team Lead you have two meetings, your team's and the leadership one. Switch between them here." : ""}`,
      },
      {
        target: "meeting-start",
        title: "Starting the meeting",
        body: "Once people are on the call, press “Start meeting” and share your screen. Everyone who hasn't joined gets a notification.\nUse “Schedule” to change the day, time or call link.",
        show: givesTasks,
        absent: "When there's no meeting running, the person who runs it sees a “Start meeting” button here. It tells everyone to join.",
      },
      {
        target: "meeting-live",
        title: "While it's running",
        body: "“End meeting” asks who was there and saves your notes. “Cancel” throws the meeting away without saving it.",
        show: givesTasks,
      },
      {
        target: "step-1",
        title: "Step 1: look at the scoreboard (5 minutes)",
        body: "Is the goal on track? Which lead measures are behind? It's the same board as the Scoreboard page, so there's nothing to prepare.",
      },
      {
        target: "step-2",
        title: "Step 2: clear the path (5 to 10 minutes)",
        body: "Everything that's blocked, and who was asked for help. Deal with each one while everybody is on the call.",
      },
      {
        target: "step-3",
        title: "Step 3: commit to this week (10 minutes)",
        body: (me) =>
          me.isOrgLeader || me.managesATeam
            ? "Go round the team. Each person says the one or two things they'll do this week that will move the numbers. Press “+ Task” next to their name to write it down there and then."
            : "Each person says the one or two things they'll do this week that will move the numbers. Your lead writes them down as tasks. You can add your own with “New task”.",
      },
      { target: "past-meetings", title: "Past meetings", body: "The last eight meetings. Click one to see who came and what was noted." },
    ],
  },

  team: {
    title: "Team",
    steps: [
      { title: "Who's on your team", body: "The people you work with, and when you meet." },
      {
        target: "team-people",
        title: "People and their roles",
        body: "Team Lead: responsible for the goal. Sets it, gives out tasks, runs the meeting.\nDeputy: does the same jobs as the Lead inside the team, except give the Lead a task or give tasks to other teams.\nEveryone else is a Member.\nOnly an Admin can choose the Lead and Deputy.",
      },
      {
        target: "team-add",
        title: "Add or remove people",
        body: "Pick someone who already has an account and press Add. The icon beside a Member's name takes them off the team. They keep their account and their tasks.\nIf the person isn't in the list, an Admin needs to create their account first.",
        show: manager,
      },
      {
        target: "team-meeting",
        title: "Your weekly meeting",
        body: (me) =>
          `The day, time and call link.${me.managesATeam ? " Press the button to change them. Use a link that stays the same every week." : " Your Lead or Deputy sets these."}`,
      },
    ],
  },

  adminPeople: {
    title: "Admin: People",
    steps: [
      {
        title: "You set up the company",
        body: "An Admin creates accounts, teams and roles. You don't set goals or hold tasks. If you have to set up from nothing, do it in this order: add people, choose the MD, create teams, then give each team a Lead.",
      },
      { target: "admin-tabs", title: "Three sections", body: "People: accounts and company roles.\nTeams: who leads and who belongs where.\nOrganization: the company's name and timezone.\nEach has its own Help." },
      {
        target: "admin-add-person",
        title: "Add a person",
        body: "Enter their name, work email and a temporary password. No email is sent to them, so you have to give them the email and password yourself. They can change the password in Account settings.",
      },
      {
        target: "admin-people",
        title: "Company roles",
        body: "Member: the normal role, including for Team Leads and Deputies.\nMD: sets company goals and can give anyone a task. Only one.\nMD Assistant: does what the MD does, except give the MD tasks. Only one.\nAdmin: sets things up, like you.\nChanging a role takes effect straight away. The MD and Assistant can't be on a team, so take them off their teams first.",
      },
      {
        target: "admin-people",
        title: "The three dots on the right",
        body: "Set a new password for someone who's locked out, or delete an account. Someone who has already done work can't be deleted, because that would erase their history. Remove them from their teams instead.",
      },
    ],
  },

  adminTeams: {
    title: "Admin: Teams",
    steps: [
      { title: "Teams", body: "Each team has one Team Lead, one Deputy and any number of Members." },
      { target: "admin-new-team", title: "Create a team", body: "Give it a name, and choose the Lead and Deputy now or later. A team can't set a goal or run a meeting until it has one of them." },
      {
        target: "admin-team-cards",
        title: "Manage a team",
        body: "“Manage” lets you add people, change who's Lead or Deputy, take people off, or archive the team.\nWhen you make someone Lead or Deputy, the person who had that role becomes a Member.",
        absent: "Once you create a team it appears here with a “Manage” button, for adding people and choosing the Lead and Deputy.",
      },
    ],
  },

  adminOrg: {
    title: "Admin: Organization",
    steps: [
      {
        target: "admin-org",
        title: "Company name and timezone",
        body: "The name shows at the top of everyone's menu.\nThe timezone matters: weekly numbers restart at midnight on Monday in this timezone, and meeting times use it.",
      },
    ],
  },

  settings: {
    title: "Account settings",
    steps: [
      { target: "settings-you", title: "Your details", body: "Your name, email, role and teams. If anything here is wrong, ask an Admin to change it." },
      { target: "settings-password", title: "Change your password", body: "Enter your current password, then the new one twice. It needs at least 8 characters. If you were given a temporary password, change it now." },
    ],
  },

  guide: {
    title: "The Guide",
    steps: [
      { title: "Everything, explained once", body: "Read “The idea” first. After that, use this page to look things up." },
      { target: "guide-week", title: "Your week", body: "What a normal week looks like for your role. You can switch to another role to see what other people do." },
      { target: "guide-howto", title: "How do I…?", body: "Step-by-step answers. “Show me” takes you to the right page and starts its walkthrough." },
      { target: "guide-words", title: "What the words mean", body: "Any word in the app you're not sure about is here." },
    ],
  },

  // ─── Dialogs ─────────────────────────────────────────────────────────────

  newTask: {
    title: "New task",
    steps: [
      { target: "nt-title", title: "Title", body: "The only box you have to fill in. Start with a verb, so it's clear what has to happen.", example: "“Call the 5 trade fair leads”, not “Leads”." },
      { target: "nt-description", title: "Description", body: "The instructions. Write it so the person can start without having to ask you anything: what to do, any links, and what “done” looks like." },
      {
        target: "nt-assign",
        title: "Assign to",
        body: (me) =>
          me.isOrgLeader
            ? "Who should do it. Your tasks reach people straight away, on any team. To hand something to a whole team, give it to the Team Lead, who can break it into smaller tasks for their people."
            : me.leadsATeam
              ? "Who should do it. People on your team get it straight away. “Needs approval” means they're on another team: their Lead or Deputy has to agree first, and you'll be told either way. You can't give tasks to other leads, the MD or Admins."
              : "Who should do it. As Deputy you can give tasks to anyone on your team except the Team Lead.",
        show: givesTasks,
      },
      { target: "nt-deadline", title: "Deadline", body: "Optional. A task counts as late from the day after this date." },
      {
        target: "nt-link",
        title: "Counts toward",
        body: "Optional, and important. Choose a lead measure if finishing this task should add to that number. Leave it on “Not linked” for ordinary work, which is perfectly fine.\nIf you link it, a box appears asking how much it counts for.",
        example: "“Call the 5 trade fair leads” counts as 5 calls.",
      },
    ],
  },

  taskDrawer: {
    title: "Inside a task",
    steps: [
      { target: "td-title", title: "What has to be done", body: "The title and instructions. Only the person who created the task can edit or delete it, using the pencil and bin at the top." },
      {
        target: "td-status",
        title: "Status",
        body: "Click the one that's true now. Only the person doing the task can change it.\nIf the task is split into smaller ones, it becomes Done by itself when they're all finished.",
      },
      {
        title: "When you're stuck: Blocked",
        body: "Choose “Blocked” and the app asks who can help. Pick anyone in the company, on any team, and say what you need. They're notified and can reply on the task.\nWhen it's sorted, set the task back to “In progress” yourself.",
      },
      { target: "td-details", title: "The details", body: "Who's doing it, who gave it, when it's due, and which lead measure it counts toward, if any." },
      {
        target: "td-subtasks",
        title: "Break it down",
        body: (me) =>
          me.isOrgLeader || me.managesATeam
            ? "Too big for one person? “Break down” splits a task that's assigned to you into smaller ones you can give to different people."
            : "Is it a big job? “Break down” splits a task of yours into smaller steps, so you can tick them off one at a time.",
      },
      { target: "td-comments", title: "Comments", body: "Ask a question or give an update here, so it stays with the task. The people involved are notified." },
    ],
  },

  goalForm: {
    title: "Setting a goal",
    steps: [
      { target: "gf-sentence", title: "Your goal in one sentence", body: "This fills in as you type. If it doesn't read like something you could clearly win or lose, change it.", example: "“From 40 clients to 70 clients by 31 December.”" },
      { target: "gf-parent", title: "Which company goal does it help?", body: "Every team goal supports one company goal. Pick the one that yours helps win." },
      { target: "gf-title", title: "What are you trying to achieve?", body: "Name the result, not the work.", example: "“Sign new corporate clients”, not “Do more sales calls”." },
      { target: "gf-numbers", title: "From, to, and measured in", body: "Where you are today, where you want to be, and what you're counting: clients, %, ₦M and so on. It also works going down, such as complaints from 30 to 5." },
      { target: "gf-deadline", title: "By when?", body: "The date you'll be judged on. The app uses it to work out whether you're on track." },
    ],
  },

  lmForm: {
    title: "Adding a lead measure",
    steps: [
      { target: "lf-tip", title: "What makes a good one", body: "It passes two tests. Can people simply decide to do it this week? If they do it, will the goal probably move?", example: "Good: “15 prospect calls”. Not good: “close 3 deals”, because the client decides that." },
      { target: "lf-name", title: "What will people do?", body: "A short name for the action, such as “Prospect calls” or “Client visits”." },
      { target: "lf-target", title: "Weekly target", body: "How many each week, what you're counting, and whether the target is for each person or shared by everyone together. Per person lets you see how each person is doing." },
      { target: "lf-feeds", title: "Count toward the company too", body: "If the company has a matching lead measure, choose it here. Everything your team does is then added there automatically, so nobody enters it twice." },
    ],
  },
} satisfies Record<string, Tour>;

export type TourKey = keyof typeof TOURS;

export function stepsFor(key: TourKey, me: Me): TourStep[] {
  const steps: TourStep[] = TOURS[key].steps;
  return steps.filter((s) => !s.show || s.show(me));
}


