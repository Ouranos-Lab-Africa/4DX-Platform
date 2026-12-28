/**
 * The words of the Guide. Same rules as tours.ts: written for someone who has never
 * heard of 4DX, at about a third-grade level. Anything in “ ” that names a button
 * must be spelled the way it is in the app. tests/words.test.ts checks both.
 */
import type { LessonKey, Role } from "./lessons";

const ALL: Role[] = ["member", "deputy", "lead", "md", "admin"];
const DO: Role[] = ["member", "deputy", "lead", "md"];
const GIVE: Role[] = ["deputy", "lead", "md"];

export const ROLES: { value: Role; label: string; is: string }[] = [
  { value: "member", label: "Member", is: "You're part of a team, and you do tasks." },
  { value: "deputy", label: "Deputy", is: "You help the Team Lead run the team." },
  { value: "lead", label: "Team Lead", is: "You run a team." },
  { value: "md", label: "MD & Assistant", is: "You lead the whole company." },
  { value: "admin", label: "Admin", is: "You set up 4DX for everyone else." },
];

export const IDEA = [
  { icon: "flag", title: "Goal", body: "The big thing you want. It can be a number to reach, or a thing to finish. It has a last day.", example: "Get the bank online by July" },
  { icon: "speed", title: "Weekly target", body: "What you do every week to reach the goal.", example: "Set up 15 devices" },
  { icon: "check_circle", title: "Task", body: "One job for one person. When it's done, the weekly target goes up.", example: "Set up the front desk router" },
  { icon: "groups", title: "Weekly meeting", body: "A short call. You look at the goal, help who is stuck, and pick new tasks.", example: "Every Monday at 10:00" },
];

/** When to do what. */
export const ROUTINE: Record<Role, { when: string; steps: string[] }[]> = {
  member: [
    { when: "Every morning", steps: ["Open Tasks.", "Is there a yellow box? Do that first. Someone is waiting for you.", "Look at your list. Start with the task at the top."] },
    { when: "During the day", steps: ["Press the circle each time you finish a task.", "Can't go on? Open the task and press “I'm stuck”. Don't wait.", "Did you do more work than your list? Press + next to the target."] },
    { when: "Once a week", steps: ["Join the team call. Press “Join call”.", "Say what you will do this week. It goes on your list."] },
  ],
  deputy: [
    { when: "Every morning", steps: ["Open Tasks. Answer the yellow boxes first.", "Look at the red number next to “My team”. Those tasks are late or stuck.", "Do your own tasks too."] },
    { when: "During the day", steps: ["Give people tasks.", "Help who is stuck.", "When 4DX asks “Is that right?”, press Yes or No."] },
    { when: "Once a week", steps: ["Help the Team Lead run the meeting. Run it yourself if the Team Lead is away.", "Check that everyone has tasks for the week."] },
  ],
  lead: [
    { when: "One time, at the start", steps: ["Set the team's goal.", "Add one or two weekly targets under it.", "Pick a day and time for the weekly meeting."] },
    { when: "Every morning", steps: ["Open Tasks. Answer the yellow boxes first.", "Look at the red number next to “My team”. Help those people."] },
    { when: "During the day", steps: ["Give people tasks.", "When 4DX asks “Is that right?”, press Yes or No."] },
    { when: "Once a week", steps: ["Run the meeting. 4DX shows you the three questions.", "Give each person a task or two before you end."] },
  ],
  md: [
    { when: "One time, at the start", steps: ["Set the company goal. One is best. Three is the most.", "Ask each Team Lead to set a goal that helps it."] },
    { when: "Every day", steps: ["Answer the yellow boxes on your Tasks page.", "Open Progress. The team that needs you most is at the top."] },
    { when: "Once a week", steps: ["Meet with your Team Leads. It's called the Leadership meeting.", "Ask the same three questions."] },
  ],
  admin: [
    { when: "One time, at the start", steps: ["Add all the people.", "Choose who is the MD.", "Make the teams, and choose who leads each one.", "Check the company name and time zone."] },
    { when: "When someone joins", steps: ["Add them, and put them in a team.", "Tell them their email and first password yourself."] },
    { when: "When someone leaves", steps: ["Switch their account off.", "Pick who takes over their tasks."] },
  ],
};

export type HowTo = { q: string; for: Role[]; steps: string[]; /** What happens after. */ then?: string; lesson?: LessonKey; /** Its video is the one about all of 4DX. */ film?: true; href?: string };

export const HOWTO: { group: string; items: HowTo[] }[] = [
  {
    group: "My tasks",
    items: [
      { q: "Finish a task", for: DO, steps: ["Open Tasks.", "Press the circle next to the task."], then: "The task leaves your list. If it counts toward a target, the target goes up. The person who gave it to you gets a message.", lesson: "finish", href: "/dashboard" },
      { q: "Undo a task I finished by mistake", for: DO, steps: ["Open Tasks.", "Press “Done” at the top of your list.", "Press the green circle next to the task."], then: "It's back on your list. If it moved a number, the number goes back too.", lesson: "undo", href: "/dashboard?show=done" },
      { q: "Add a task for myself", for: DO, steps: ["Open Tasks.", "Press the line that says “Add a task and press Enter”.", "Type the job. Press Enter.", "Do you want to pick a day? Press “New task” instead."], then: "It shows on your list right away.", lesson: "add", href: "/dashboard" },
      { q: "Make a task that repeats", for: DO, steps: ["Press “New task” and say what the job is.", "Pick the day it's due first.", "Press “Repeat”. Pick every work day, every week or every month.", "Press the button to add the task."], then: "When it's done, the next one goes on the list with its new date. To stop it, open the task, press the three dots, then “Edit”, and pick “No, just once”.", lesson: "repeat", href: "/dashboard?new=1" },
      { q: "Tell people I've started", for: DO, steps: ["Press the task's name.", "Press “Start”."], then: "The circle turns blue. Now your Team Lead knows you're on it.", lesson: "start", href: "/dashboard" },
      { q: "Say I'm stuck", for: DO, steps: ["Press the task's name.", "Press “I'm stuck”.", "Pick who can help you. It can be anyone.", "Say what you need. Press “Ask for help”.", "When you can go on, press “I'm moving again”."], then: "The task turns red. The person you picked gets a message. Your Team Lead can see it too. When that person presses “Sorted”, the red goes away by itself.", lesson: "stuck", href: "/dashboard" },
      { q: "Read or write a comment", for: DO, steps: ["Press the task's name.", "Go down to Comments.", "Type what you want to say. Press “Send”."], then: "The people on this task get a message.", lesson: "comment", href: "/dashboard" },
      { q: "Break a big task into small ones", for: DO, steps: ["Press one of your own tasks.", "Press “Break into smaller tasks”.", "Type the first small job. Press “Add task”.", "Do it again for the next one."], then: "When all the small ones are done, the big one is done too.", lesson: "split", href: "/dashboard" },
      { q: "Change or delete a task", for: DO, steps: ["Press the task's name.", "Press the three dots at the top.", "Press “Edit” or “Delete”."], then: "No three dots? Then someone else made the task. Ask that person to change it.", lesson: "change", href: "/dashboard" },
      { q: "Bring back a task I deleted", for: DO, steps: ["Look at the bottom of the screen right after you delete it.", "Press “Undo”. Be quick. It goes away after a few seconds."], then: "The task comes back, with its comments.", lesson: "restore" },
      { q: "Find anything", for: ALL, steps: ["Press the magnifying glass at the top. It opens into a box.", "Type one word: a task, a name, a team or a setting.", "Press what you want."], then: "Finished tasks show up too. If you spell it a bit wrong, it still finds it.", lesson: "find", href: "/dashboard" },
      { q: "Find someone in the company", for: ALL, steps: ["Open Team and press “People” at the top. No Team in your menu? People is there instead.", "Type a name, a role or a team.", "Press the person. You see their team and email, and what you can do together."], then: "You can ask them for help with one of your tasks. If you run a team, you can give a task too.", lesson: "people", href: "/dashboard/people" },
    ],
  },
  {
    group: "Helping each other",
    items: [
      { q: "Help someone who asked me", for: DO, steps: ["Open Tasks. Look for the yellow box.", "Press “Reply” to open their task and write back.", "When you have helped, press “Sorted”."], then: "The yellow box goes away, and their task is not stuck any more. They get a message.", lesson: "help", href: "/dashboard" },
      { q: "Read my messages", for: ALL, steps: ["Press the bell at the top.", "Press a message."], then: "It opens the thing it's about. The number on the bell goes down. If you open a task yourself, its messages stop counting too.", lesson: "bell" },
      { q: "Give someone a task", for: GIVE, steps: ["Press “New task”.", "Say what to do.", "Under “Who will do it?”, press Change and pick a person.", "Pick a day. Press “Give task”."], then: "They get a message, and it shows on their list. If they're in another team, that team's Lead or Deputy must say yes first.", lesson: "give", href: "/dashboard?new=1" },
      { q: "Check on tasks I gave out", for: GIVE, steps: ["Open Tasks.", "Press “I gave out”."], then: "You see each task, who has it, and how it's going.", lesson: "given", href: "/dashboard?who=given" },
      { q: "See who is late or stuck", for: GIVE, steps: ["Open Tasks.", "Look for the red number at the top. Press it.", "Press “Stuck” to see only the stuck ones.", "Press a task to see why."], then: "Write a comment there, or call the person.", lesson: "late", href: "/dashboard/tasks?view=blocked" },
      { q: "Say yes or no to a task for my people", for: ["deputy", "lead"], steps: ["Another team wants to give your person a job. You see it in the yellow box on Tasks.", "Press “Approve” to say yes.", "Press “Decline” to say no. Then say why."], then: "Yes puts it on that person's list. No sends it back to who asked.", lesson: "approve", href: "/dashboard" },
    ],
  },
  {
    group: "Goals and numbers",
    items: [
      { q: "See if we're winning", for: ALL, steps: ["Open Progress.", "Look at the goal at the top. Then look at the week's targets.", "Press “Last week” to see how last week ended."], then: "Press any number to see what is behind it.", lesson: "progress", href: "/dashboard/scoreboard" },
      { q: "Count work that wasn't on my list", for: ["member", "deputy", "lead"], steps: ["Open Tasks.", "Press + next to the weekly target.", "Say how many you did. Then press the button to add it."], then: "The target goes up right away.", lesson: "extra", href: "/dashboard" },
      { q: "Say a big step is done, or we got a result", for: DO, steps: ["Is there a task for it? Open it and press “We got it”.", "No task? Open Progress. Press the Add button on the goal."], then: "The goal goes up right away. Then the person who runs the goal is asked if it's right.", lesson: "result", href: "/dashboard/scoreboard" },
      { q: "Link a task to a big goal", for: DO, steps: ["Press “New task” and say what the job is.", "Press “Count toward a target or goal”.", "Pick the goal. It's under “A result for a goal”.", "Say how many steps it adds. Then press the button to add the task."], then: "The task gets a little flag. When it's done, the goal goes up. Did you make the task already? Open it, press the three dots, then “Edit”.", lesson: "link", href: "/dashboard?new=1" },
      { q: "Follow something that takes months", for: DO, steps: ["Make one task for the big result, like “Get the firewall”.", "Press “Count toward a target or goal” and pick the goal.", "Break it into smaller tasks, like pick them, pay for them, and bring them in.", "Leave the big one open while you work.", "When you know the answer, press “We got it” or “It didn't happen”."], then: "The goal only moves if you got it. On Progress, people can see it's in the works.", lesson: "months", href: "/dashboard?new=1" },
      { q: "Answer “Is that right?”", for: GIVE, steps: ["A number went up. 4DX wants a person to check it. It's in the yellow box on Tasks.", "Is it true? Press “Yes”.", "Is it wrong? Press “No”.", "Then press “Not true” to send it back. Or press “Correct the number” to type the right one."], then: "If you send it back, the number goes down again. The task goes back to that person, with your note.", lesson: "check", href: "/dashboard" },
      { q: "Set a goal", for: GIVE, steps: ["Open Progress.", "Press “Set team goal”. The MD presses “Set a company goal”.", "Say what you want. Then the number today, the number you want, and the last day.", "Press “Set goal”."], then: "Everyone can see it on Progress. The company goal has to come first. Then teams can set theirs.", lesson: "goal", href: "/dashboard/scoreboard" },
      { q: "Add a weekly target", for: GIVE, steps: ["Open Progress.", "Press “Add weekly target”. Don't see it? Press the three dots on the goal.", "Say what people will do, how many a week, and if it's per person."], then: "It shows on each person's Tasks page. It starts from zero every Monday.", lesson: "target", href: "/dashboard/scoreboard" },
      { q: "Change or close a goal", for: GIVE, steps: ["Open Progress.", "Press the three dots on the goal.", "Press “Edit goal” to change it.", "Is it over? Press “We reached it”, “We missed it” or “Drop this goal”."], then: "A closed goal leaves the page, and its number stops moving.", lesson: "close", href: "/dashboard/scoreboard" },
      { q: "Change or remove a weekly target", for: GIVE, steps: ["Open Progress.", "Press the target. Then press “Edit target”.", "Change it and press “Save”.", "Want it gone? Press “Remove”. Then hold the red button until it fills up."], then: "Tasks that are done stay.", lesson: "retarget", href: "/dashboard/scoreboard" },
    ],
  },
  {
    group: "Team and meetings",
    items: [
      { q: "Join the weekly meeting", for: DO, steps: ["When it's time, a black bar shows at the top of 4DX.", "Press “Join call” on it.", "You can also find it on the Team page."], then: "Your video call opens. Keep 4DX open too, so you can follow along.", lesson: "join", href: "/dashboard/team" },
      { q: "Run the weekly meeting", for: GIVE, steps: ["The first time, open Team and press “Choose a time”.", "On the day, press “Open meeting”, then “Start meeting”.", "Go through the three questions.", "Press “End meeting”. Tick who came, and write notes."], then: "Everyone can read the notes later on Team, under Past meetings.", lesson: "meeting", href: "/dashboard/team" },
      { q: "Bring someone into a meeting", for: GIVE, steps: ["Open Team.", "Press the button to add someone to the meeting.", "Pick the person."], then: "They get a message. It's only for that one meeting.", lesson: "guest", href: "/dashboard/team" },
      { q: "Add someone to my team", for: ["deputy", "lead"], steps: ["Open Team.", "Pick a name and press “Add”.", "Is the name not there? Ask an Admin to add that person to 4DX first."], then: "They see the team's goal and targets right away.", lesson: "addmember", href: "/dashboard/team" },
    ],
  },
  {
    group: "Setting up",
    items: [
      { q: "Search and sort people", for: ["admin"], steps: ["Open Admin.", "Type what you know: a name, an email, a role, a team or a date.", "Press a word at the top of the list to sort by it. Press it again to turn it around."], then: "On a phone, use “Sort by”.", lesson: "sortpeople", href: "/dashboard/admin" },
      { q: "Add a new person", for: ["admin"], steps: ["Open Admin and press “Add person”.", "Type their name, their email and a first password.", "Pick their role and team. Press “Add”."], then: "4DX does not email them. Tell them the email and password yourself.", lesson: "person", href: "/dashboard/admin" },
      { q: "Change what someone can do", for: ["admin"], steps: ["Open Admin.", "Find their name. Pick a new role next to it.", "Press “Change role”."], then: "What they see changes right away. There is one MD and one MD Assistant.", lesson: "role", href: "/dashboard/admin" },
      { q: "Make a team or change who leads it", for: ["admin"], steps: ["Open Admin. Press “Teams”.", "Press “New team” to make one.", "Press “Manage” on a team to change its people."], then: "Each team has one Team Lead and one Deputy. If you pick a new one, the old one becomes a Member.", lesson: "team", href: "/dashboard/admin?tab=teams" },
      { q: "Remove someone who left", for: ["admin"], steps: ["Open Admin.", "Press the three dots by their name. Then press “Switch account off”.", "Pick who takes over their tasks. Press “Switch off”."], then: "They can't sign in any more. Their old work stays. You can switch them back on.", lesson: "leaves", href: "/dashboard/admin" },
      { q: "Help someone who forgot their password", for: ["admin"], steps: ["Open Admin.", "Press the three dots by their name.", "Press “Set a new password”. Type one and tell them what it is."], then: "They can sign in with it right away.", lesson: "reset", href: "/dashboard/admin" },
      { q: "Change the company name or time zone", for: ["admin"], steps: ["Open Admin.", "Press “Organization”."], then: "The time zone decides when a new week starts, and when meetings begin.", lesson: "org", href: "/dashboard/admin?tab=org" },
      { q: "Watch the video again", for: ALL, steps: ["Press your name. On a phone, press your letters at the top.", "Press “How 4DX works”.", "Press “Watch the video”."], then: "It takes 3 minutes. After that, you can practice.", film: true, href: "/dashboard/guide" },
      { q: "Make 4DX dark, or light again", for: ALL, steps: ["Press your name. On a phone, press your letters at the top.", "Press “Account settings”.", "Under “Preferred theme”, pick Light or Dark."], then: "The page changes right away. It stays that way on this device.", lesson: "theme", href: "/dashboard/settings" },
      { q: "Change my password", for: ALL, steps: ["Press your name. On a phone, press your letters at the top.", "Press “Account settings”.", "Type the old password. Then type the new one two times."], then: "Use the new one the next time you sign in.", lesson: "newpass", href: "/dashboard/settings" },
    ],
  },
];

type Tone = "neutral" | "green" | "amber" | "red" | "blue" | "dark";
/** Everything a person may see on the screen and wonder about. `show` says how it's drawn. */
export const SIGNS: { group: string; items: { show: { icon: string; colour: string; filled?: true } | { badge: string; tone: Tone } | { count: string; tone: "red" | "amber" } | { dot: true }; name: string; means: string }[] }[] = [
  {
    group: "The sign next to a task",
    items: [
      { show: { icon: "radio_button_unchecked", colour: "text-zinc-500" }, name: "Empty circle", means: "Not done yet. Press it when you finish." },
      { show: { icon: "timelapse", colour: "text-sky-600" }, name: "Blue circle", means: "Someone has started it." },
      { show: { icon: "check_circle", colour: "text-emerald-600", filled: true }, name: "Green tick", means: "It's done." },
      { show: { icon: "block", colour: "text-red-600" }, name: "Red sign", means: "Stuck. This person can't go on without help." },
      { show: { icon: "hourglass_top", colour: "text-amber-600" }, name: "Hourglass", means: "Waiting for another team to say yes." },
      { show: { icon: "repeat", colour: "text-zinc-500" }, name: "Two arrows", means: "This task repeats. When it's done, the next one goes on the list." },
      { show: { icon: "flag", colour: "text-zinc-700" }, name: "Little flag", means: "This task is for a goal. When you get it, the goal moves." },
      { show: { icon: "chat_bubble", colour: "text-zinc-500" }, name: "Speech bubble", means: "It has comments. The number says how many." },
    ],
  },
  {
    group: "Colours",
    items: [
      { show: { badge: "On track", tone: "green" }, name: "Green", means: "Good. You're where you should be today." },
      { show: { badge: "Behind", tone: "amber" }, name: "Yellow", means: "A bit behind. You can still catch up this week." },
      { show: { badge: "Behind", tone: "red" }, name: "Red", means: "Far behind. This needs help now." },
      { show: { badge: "Not started", tone: "neutral" }, name: "Grey", means: "The week is new. It's too soon to tell." },
      { show: { badge: "Due today", tone: "amber" }, name: "Due today", means: "Do it before the day ends." },
      { show: { badge: "Late · 2 days", tone: "red" }, name: "Late", means: "The day has passed, and it's not done." },
      { show: { badge: "Not confirmed yet", tone: "amber" }, name: "Not confirmed yet", means: "It counts already. Someone still has to say it's right." },
    ],
  },
  {
    group: "Numbers",
    items: [
      { show: { count: "2", tone: "red" }, name: "Red number on the bell", means: "Messages you haven't seen yet." },
      { show: { count: "2", tone: "red" }, name: "Red number on a tab", means: "Tasks that are late or stuck. It stays until they're fixed." },
      { show: { count: "1", tone: "amber" }, name: "Yellow number", means: "People who are waiting for you." },
      { show: { dot: true }, name: "Blue dot", means: "A new message." },
      { show: { icon: "cloud_upload", colour: "text-amber-800" }, name: "Little cloud", means: "Saved on your device. 4DX sends it when you have internet." },
    ],
  },
];

export const PAGES: { name: string; icon: string; for: Role[]; about: string; has: [string, string][]; href: string }[] = [
  {
    name: "Tasks",
    icon: "checklist",
    for: DO,
    about: "Your jobs. Start here every day.",
    has: [
      ["Red and yellow buttons at the top", "What is late, stuck or due today. Press one to go to it."],
      ["Waiting for you", "Yellow boxes. Someone needs an answer from you."],
      ["Targets this week", "How much is done, and how much there is to do. Press one to see what was counted."],
      ["Your list", "Late tasks come first. Then this week, later, and tasks with no date."],
      ["To do and Done", "Press “Done” to see what you have finished."],
    ],
    href: "/dashboard?help=1",
  },
  {
    name: "Progress",
    icon: "trending_up",
    for: ALL,
    about: "Are we winning? This page tells you.",
    has: [
      ["The goal", "The big number, and how close you are. Press the number to see what moved it."],
      ["In the works", "Results people are working on right now. They're not counted yet."],
      ["This week's targets", "Press one to see how much each person did."],
      ["People or Teams", "Who needs help is at the top. Press a name to see more."],
      ["This week and Last week", "Switch between the two at the top."],
    ],
    href: "/dashboard/scoreboard?help=1",
  },
  {
    name: "Team",
    icon: "groups",
    for: DO,
    about: "Who you work with, and when you meet.",
    has: [
      ["Weekly meeting", "The day, the time, and the link to the call."],
      ["Past meetings", "Who came, and the notes."],
      ["Who is in it", "Everyone in the team, and who leads it."],
      ["People, at the top", "Everyone in the company."],
    ],
    href: "/dashboard/team?help=1",
  },
  {
    name: "People",
    icon: "person",
    for: ALL,
    about: "Everyone in the company. It's inside Team.",
    has: [
      ["The list", "Each person's role, team and email."],
      ["Search and sort", "Type a name, a team or a role. Sort by any of them."],
      ["Press a name", "Send an email. Ask for help with a task. Team Leads can give a task, or add them to a meeting."],
    ],
    href: "/dashboard/people?help=1",
  },
  {
    name: "Admin",
    icon: "admin_panel_settings",
    for: ["admin"],
    about: "Where you set things up.",
    has: [
      ["People", "Add people. Choose what they can do. Set a new password."],
      ["Teams", "Make teams, and choose who leads them."],
      ["Organization", "The company name and time zone."],
    ],
    href: "/dashboard/admin?help=1",
  },
];

/** On every page. */
export const ALWAYS: [icon: string, name: string, does: string][] = [
  ["add", "New task", "Makes a new job. On a phone, it's the round + button."],
  ["search", "Search", "Finds anything: tasks, people, goals, teams, messages, settings and help."],
  ["help", "Help", "Walks you through the page you're on. Lost? Press this."],
  ["notifications", "The bell", "Shows your messages."],
  ["account_circle", "Your name", "Opens this guide, your password, the app, and “Sign out”."],
  ["swipe", "On a phone", "Swipe left or right to change pages. Swipe a task right to close it. Hold a button at the bottom for shortcuts."],
];

export const WHO: [string, string][] = [
  ["MD", "Anyone, but not Admins"],
  ["MD Assistant", "Anyone, but not the MD or Admins"],
  ["Team Lead", "Anyone in their team. People in other teams too, if that team's Lead or Deputy says yes"],
  ["Deputy", "Anyone in their team, but not the Team Lead"],
  ["Member", "Only themselves"],
];

export const PROBLEMS: { q: string; for: Role[]; a: string }[] = [
  { q: "I can't sign in", for: ALL, a: "Check your email first. Is it spelled right? Then type your password again, slowly. Still no? Ask your Admin for a new password." },
  { q: "4DX asked me to sign in again", for: ALL, a: "That's normal. It signs you out after 8 hours, to keep your work safe. Just sign in again." },
  { q: "I can't press the circle on a task", for: DO, a: "Is it someone else's task? Only that person can finish it. Does it have small parts? Finish those first. Then the big one closes by itself." },
  { q: "I finished a task, but the target didn't go up", for: DO, a: "That task doesn't count toward a target. Press + next to the target to add the work. Next time, press “Count toward a target or goal” when you make the task." },
  { q: "The number on the goal is wrong", for: DO, a: "Press the number. You see all that moved it. Tell your Team Lead which one is wrong. The Team Lead can put it right." },
  { q: "A task is gone from my list", for: DO, a: "It may be done. Press “Done” to look. You can also use Search. If it's not there, the person who gave it to you may have deleted it." },
  { q: "I can't find a button this guide talks about", for: ALL, a: "Not everyone has the same buttons. Go up to “What you do” and check your role. If you think it's wrong, ask your Admin." },
  { q: "My page is empty", for: DO, a: "You may not be in a team yet. Ask your Admin to add you. If you are in a team, you just have no tasks right now." },
  { q: "I have no internet", for: ALL, a: "Keep working. You can read, and you can add, finish or comment on tasks. 4DX keeps it on your device, and sends it when you're back. To delete, to answer “Is that right?” or to sign in, you need internet." },
  { q: "It says some changes couldn't be saved", for: ALL, a: "Something changed while you had no internet. Maybe someone deleted the task. Press “See why”. Then press “Try again” or “Forget it”." },
  { q: "I pressed the wrong thing", for: ALL, a: "Don't worry. 4DX asks you before anything big. For the biggest ones, you hold the button down. You can open a done task again. You can press “Undo” right after you delete one." },
];

export const WORDS: [string, string][] = [
  ["4DX", "Short for “The 4 Disciplines of Execution”. It's a way to reach big goals."],
  ["Goal", "The big thing you want, with a last day. It's a number to reach, or a thing to finish."],
  ["Weekly target", "What to do each week to reach the goal."],
  ["Task", "One job for one person."],
  ["Part", "A small task inside a big one."],
  ["On track", "Where you should be today."],
  ["Behind", "Not yet where you should be today."],
  ["Stuck", "You can't go on until someone helps you."],
  ["Confirm", "To say that a number is right."],
  ["Approve", "To say yes to a task from another team."],
  ["Team Lead", "The person who runs a team."],
  ["Deputy", "The person who helps the Team Lead."],
  ["MD", "The boss of the company."],
  ["Admin", "The person who adds people and teams to 4DX."],
];
