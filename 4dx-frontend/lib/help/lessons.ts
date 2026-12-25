/**
 * Practice: each lesson is a pretend screen where the person presses the real
 * buttons. Nothing here touches real data. See practice.tsx for how it's drawn.
 *
 * Exactly one thing on a scene has `press: true`: that's what the step asks for.
 * A scene without one is for reading, and has a Next button.
 * Same writing rules as tours.ts; button names must match the app (tests/words.test.ts checks both).
 */
import type { Me } from "../types";

export type Role = "member" | "deputy" | "lead" | "md" | "admin";

export function roleOf(me: Me): Role {
  if (me.isOrgLeader) return "md";
  if (me.leadsATeam) return "lead";
  if (me.managesATeam) return "deputy";
  if (me.isAdmin && me.teams.length === 0) return "admin";
  return "member";
}

type Tone = "neutral" | "green" | "amber" | "red" | "blue" | "dark";
type Press = { press?: true };
export type Btn = Press & { label: string; icon?: string; look?: "primary" | "secondary" | "ghost" | "success" | "danger" };

export type Item =
  | (Press & { is: "task"; name: string; notes?: string[]; tags?: [string, Tone][]; state?: "todo" | "done" | "stuck" | "waiting"; pressCircle?: true; buttons?: Btn[]; who?: string })
  | (Press & { is: "target"; name: string; now: number; of: number; unit: string; health: "green" | "amber" | "red"; tag: string; plus?: true; pressPlus?: true })
  | { is: "goal"; name: string; now: number; of: number; unit: string; tag: [string, Tone]; by: string; button?: Btn; pressNumber?: true }
  | (Press & { is: "add"; text?: string })
  | { is: "buttons"; list: Btn[] }
  | (Press & { is: "field"; label: string; value?: string; hint?: string; long?: true })
  | { is: "choices"; label?: string; list: (Press & { label: string; on?: true; count?: number })[] }
  | (Press & { is: "person"; name: string; note?: string; tag?: [string, Tone]; dots?: true; pressDots?: true; came?: true })
  | { is: "yellow"; text: string; more?: string; buttons: Btn[] }
  | { is: "says"; who: string; text: string }
  | { is: "pill"; label: string; tone: "red" | "amber"; press?: true }
  | { is: "heading"; text: string; count?: number }
  | { is: "text"; text: string }
  | (Press & { is: "message"; text: string; more?: string; unread?: true });

export type Scene = {
  page: "Tasks" | "Progress" | "Team" | "Admin";
  title: string;
  body: Item[];
  bell?: number;
  pressBell?: true;
  pressNew?: true;
  pressNav?: "Tasks" | "Progress" | "Team";
  /** Something open on top of the page. */
  over?: { is: "window" | "side" | "menu"; title: string; body: Item[]; buttons?: Btn[] };
  toast?: string;
};

export type Step = { say: string; why?: string; scene: Scene };
/** One question at the end, to see if it stuck. The film of the lesson asks the same one. */
export type Quiz = { ask: string; right: string; wrong: string; because: string };
export type Lesson = { title: string; about: string; steps: Step[]; learned: string; quiz: Quiz };

const DEVICES = (now: number): Item => ({ is: "target", name: "Set up devices", now, of: 15, unit: "devices", health: now < 8 ? "amber" : "green", tag: now < 8 ? "Behind" : "On track", plus: true });
const ROUTER: Item = { is: "task", name: "Set up the front desk router", notes: ["from Tunde", "+1 device"], tags: [["Due today", "amber"]] };
const MAP: Item = { is: "task", name: "Draw the network map", notes: ["from Tunde"], tags: [["Due Friday", "neutral"]] };
const HEAD: Item = { is: "heading", text: "My targets this week" };
const TODO: Item = { is: "heading", text: "To do" };
const ADD: Item = { is: "add" };
const mine = (extra: Partial<Scene> & { body: Item[] }): Scene => ({ page: "Tasks", title: "My tasks", ...extra });
/** The story in every lesson: a tech team that puts a bank on a new network. The intro video tells the same one. */
const BANK = (now: number, more: Partial<Extract<Item, { is: "goal" }>> = {}): Item => ({ is: "goal", name: "Get the bank online", now, of: 8, unit: "steps", tag: ["On track", "green"], by: "by 10 July", ...more });

export const LESSONS = {
  look: {
    title: "Read your Tasks page",
    about: "Know what each part of the page means.",
    steps: [
      { say: "This is your Tasks page. It has your jobs on it. You start here every day.", scene: mine({ bell: 1, body: [HEAD, DEVICES(6), TODO, ADD, ROUTER, MAP] }) },
      { say: "This is a weekly target. You did 6 devices. You should do 15 this week.", why: "The bar is yellow. That means you're a bit behind.", scene: mine({ body: [HEAD, DEVICES(6)] }) },
      { say: "This is a task. Read it like this. The job is “Set up the front desk router”. Tunde gave it to you. You must do it today.", why: "“+1 device” means your target goes up by 1 when it's done.", scene: mine({ body: [TODO, ROUTER] }) },
      { say: "Press the task's name to read more about it.", scene: mine({ body: [TODO, { ...ROUTER, press: true } as Item, MAP] }) },
      { say: "Here is the whole task. You can see who it's from, and when to do it. You can also write a comment.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "side", title: "Set up the front desk router", body: [{ is: "text", text: "It is in the box by the door." }, { is: "buttons", list: [{ label: "Done", icon: "check", look: "success" }, { label: "Start", icon: "play_arrow" }, { label: "I'm stuck", icon: "front_hand" }] }, { is: "text", text: "From: Tunde" }, { is: "text", text: "Due: today" }, { is: "field", label: "Comments" }] } }) },
    ],
    learned: "Your page shows your targets first, then your jobs. Press a job's name to read more.",
    quiz: { ask: "Two jobs. One is due today. One is due Friday, but it's easy. Which is first?", right: "The one due today", wrong: "The easy one", because: "Easy jobs feel good. But the one due today can't wait." },
  },
  finish: {
    title: "Finish a task",
    about: "Tell the app a job is done.",
    steps: [
      { say: "You set up the router. The job is done. Press the circle next to it.", scene: mine({ body: [HEAD, DEVICES(6), TODO, { ...ROUTER, pressCircle: true } as Item, MAP] }) },
      { say: "Look at the target. It went from 6 to 7. You didn't have to count.", why: "The task leaves your list. Tunde gets a message that you did it.", scene: mine({ body: [HEAD, DEVICES(7), TODO, MAP] }) },
      { say: "Oh no, did you press it by mistake? That's fine. Press “Done” to see your finished tasks.", scene: mine({ body: [{ is: "choices", list: [{ label: "To do", on: true }, { label: "Done", press: true }] }, MAP] }) },
      { say: "Here it is. Press the green circle.", scene: mine({ body: [{ is: "choices", list: [{ label: "To do" }, { label: "Done", on: true }] }, { ...ROUTER, state: "done", tags: [], pressCircle: true } as Item] }) },
      { say: "It's back on your list. The target went back to 6 too.", scene: mine({ body: [HEAD, DEVICES(6), TODO, ROUTER, MAP] }) },
    ],
    learned: "Press the circle when a job is done. Press it again to undo.",
    quiz: { ask: "You did the job, but you didn't press the circle. What does your team see?", right: "A job that isn't done", wrong: "A job that's done", because: "They only see what you press. The number hasn't moved." },
  },
  add: {
    title: "Add a task for yourself",
    about: "Write down a job so you don't forget it.",
    steps: [
      { say: "You need to print the name cards. Press “Add a task”. We'll type it for you.", scene: mine({ body: [TODO, { is: "add", press: true }, ROUTER, MAP] }) },
      { say: "Now press Enter. Here, press the line again.", scene: mine({ body: [TODO, { is: "add", text: "Print the name cards", press: true }, ROUTER, MAP] }) },
      { say: "It's on your list. That's the fast way. Do you want to pick a day too? Press “New task”.", why: "On a phone, it's the round + button.", scene: mine({ pressNew: true, body: [TODO, ADD, ROUTER, MAP, { is: "task", name: "Print the name cards" }] }) },
      { say: "First say what the job is. Press the box.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", press: true }, { is: "choices", label: "By when?", list: [{ label: "No date", on: true }, { label: "Today" }, { label: "Tomorrow" }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Now pick the day. Press “Tomorrow”.", why: "If it isn't done by then, it turns red.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Buy ink for the printer" }, { is: "choices", label: "By when?", list: [{ label: "No date", on: true }, { label: "Today" }, { label: "Tomorrow", press: true }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Good. Press “Add task”.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Buy ink for the printer" }, { is: "choices", label: "By when?", list: [{ label: "No date" }, { label: "Today" }, { label: "Tomorrow", on: true }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary", press: true }] } }) },
      { say: "There it is, with its day.", scene: mine({ toast: "Task added", body: [TODO, ADD, ROUTER, { is: "task", name: "Buy ink for the printer", tags: [["Due tomorrow", "neutral"]] }, MAP] }) },
    ],
    learned: "Type it and press Enter for a fast one. Use “New task” when you want to pick a day.",
    quiz: { ask: "A client wants a price list by Thursday. Where does it go?", right: "New task, with Thursday picked", wrong: "The quick line, with no day", because: "If you pick the day, it turns red when it's late. So you can't miss it." },
  },
  link: {
    title: "Link a task to a big goal",
    about: "So your work moves the goal.",
    steps: [
      { say: "Your team wants to get a bank online. Showing them a demo is one big step. Press “New task”.", scene: mine({ pressNew: true, body: [TODO, MAP] }) },
      { say: "First, say what the job is. Press the box.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", press: true }, { is: "choices", label: "By when?", list: [{ label: "No date", on: true }, { label: "Today" }, { label: "Friday" }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Now link it. Press “Count toward a target or goal”.", why: "If you skip this, you do the work but the goal doesn't move.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Show the bank a demo" }, { is: "choices", label: "By when?", list: [{ label: "No date" }, { label: "Today" }, { label: "Friday", on: true }] }, { is: "buttons", list: [{ label: "Instructions", icon: "add", look: "ghost" }, { label: "Count toward a target or goal", icon: "add", look: "ghost", press: true }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Right now it counts for nothing. Press the box to change that.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Show the bank a demo" }, { is: "field", label: "What does it count toward?", value: "Nothing, just a task", press: true }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Pick the goal. Press “Get the bank online”.", why: "Is it one of the big steps? Pick the goal. Is it everyday work? Pick a weekly target.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "choices", label: "A result for a goal", list: [{ label: "Get the bank online (steps)", press: true }] }, { is: "choices", label: "Weekly targets", list: [{ label: "Set up devices" }, { label: "Site visits" }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "It's one step, so leave it at 1. Press “Add task”.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Show the bank a demo" }, { is: "field", label: "What does it count toward?", value: "Get the bank online (steps)" }, { is: "field", label: "How many steps?", value: "1" }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary", press: true }] } }) },
      { say: "See the little flag? It means this task is linked to the goal. When it's done, the goal goes up by 1.", scene: mine({ toast: "Task added", body: [TODO, { is: "task", name: "Show the bank a demo", notes: ["⚑ +1 step"], tags: [["Due Friday", "neutral"]] }, MAP] }) },
    ],
    learned: "Press “Count toward a target or goal” when you make the task. Then pick the goal.",
    quiz: { ask: "You must label 40 cables this week. What do you link it to?", right: "The weekly target", wrong: "The big goal", because: "Everyday work counts for the week. Only a big step counts for the goal." },
  },
  stuck: {
    title: "Say you're stuck",
    about: "Get help when you can't go on.",
    steps: [
      { say: "You can't draw the map. You don't know how many floors the bank has. Press the task's name.", scene: mine({ body: [TODO, ROUTER, { ...MAP, press: true } as Item] }) },
      { say: "Press “I'm stuck”.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "side", title: "Draw the network map", body: [{ is: "buttons", list: [{ label: "Done", icon: "check", look: "success" }, { label: "Start", icon: "play_arrow" }, { label: "I'm stuck", icon: "front_hand", press: true }] }, { is: "text", text: "From: Tunde" }] } }) },
      { say: "Who knows that? Ngozi does. Press her name.", why: "You can ask anyone in the company.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "side", title: "Who can help you?", body: [{ is: "person", name: "Chioma Eze", note: "Network" }, { is: "person", name: "Ngozi Nwosu", note: "Office", press: true }, { is: "person", name: "Tunde Bakare", note: "Network" }] } }) },
      { say: "Say what you need. Press the box and we'll type it.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "side", title: "Who can help you?", body: [{ is: "person", name: "Ngozi Nwosu", note: "Office", tag: ["Picked", "dark"] }, { is: "field", label: "What do you need?", long: true, press: true }], buttons: [{ label: "Just mark me stuck" }, { label: "Ask for help", look: "primary" }] } }) },
      { say: "Press “Ask for help”.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "side", title: "Who can help you?", body: [{ is: "person", name: "Ngozi Nwosu", note: "Office", tag: ["Picked", "dark"] }, { is: "field", label: "What do you need?", long: true, value: "How many floors does the bank have?" }], buttons: [{ label: "Just mark me stuck" }, { label: "Ask for help", look: "primary", press: true }] } }) },
      { say: "The task is red now. Ngozi got a message. Your Team Lead can see it too.", why: "Being stuck is not bad. Hiding it is. Now people can help you.", scene: mine({ body: [{ is: "pill", label: "1 stuck", tone: "red" }, TODO, ROUTER, { is: "task", name: "Draw the network map", state: "stuck", tags: [["Stuck, asked Ngozi", "red"]] }] }) },
      { say: "Ngozi told you. You can go on. Press the task.", scene: mine({ body: [{ is: "pill", label: "1 stuck", tone: "red" }, TODO, ROUTER, { is: "task", name: "Draw the network map", state: "stuck", tags: [["Stuck, asked Ngozi", "red"]], press: true }] }) },
      { say: "Press “I'm moving again”.", scene: mine({ body: [TODO, ROUTER, MAP], over: { is: "side", title: "Draw the network map", body: [{ is: "text", text: "You're stuck on this. Asked Ngozi for help." }, { is: "buttons", list: [{ label: "Done", icon: "check", look: "success" }, { label: "I'm moving again", press: true }] }] } }) },
      { say: "The red is gone. If Ngozi presses “Sorted” first, it goes away by itself.", scene: mine({ body: [TODO, ROUTER, MAP] }) },
    ],
    learned: "Press “I'm stuck” and pick someone. Press “I'm moving again” when you can go on.",
    quiz: { ask: "You need a code from the bank. They say, “Maybe tomorrow.” What now?", right: "Say I'm stuck, and why", wrong: "Wait, and tell nobody", because: "Someone on your team may know a faster way." },
  },
  help: {
    title: "Help someone who is stuck",
    about: "Someone asked you. Here's what to do.",
    steps: [
      { say: "A yellow box means someone is waiting for you. Amaka has a question. Press “Reply”.", scene: mine({ bell: 1, body: [{ is: "heading", text: "Waiting for you", count: 1 }, { is: "yellow", text: "Amaka Obi needs your help with “Draw the network map”", more: "How many floors does the bank have?", buttons: [{ label: "Sorted" }, { label: "Reply", look: "primary", press: true }] }, TODO, ADD] }) },
      { say: "This opens her task. Write back to her. Press the box and we'll type it.", scene: mine({ body: [TODO], over: { is: "side", title: "Draw the network map", body: [{ is: "says", who: "Amaka Obi", text: "How many floors does the bank have?" }, { is: "field", label: "Comments", press: true }], buttons: [{ label: "Send" }] } }) },
      { say: "Press “Send”.", scene: mine({ body: [TODO], over: { is: "side", title: "Draw the network map", body: [{ is: "says", who: "Amaka Obi", text: "How many floors does the bank have?" }, { is: "field", label: "Comments", value: "The bank has 3 floors." }], buttons: [{ label: "Send", press: true }] } }) },
      { say: "Amaka gets a message. Now you've helped her. Press “Sorted”.", why: "The yellow box stays until you press Sorted, or until she can go on.", scene: mine({ body: [{ is: "heading", text: "Waiting for you", count: 1 }, { is: "yellow", text: "Amaka Obi needs your help with “Draw the network map”", more: "How many floors does the bank have?", buttons: [{ label: "Sorted", press: true }, { label: "Reply", look: "primary" }] }, TODO, ADD] }) },
      { say: "The yellow box is gone. Amaka's task is not stuck any more, and she got a message.", scene: mine({ toast: "Marked as sorted", body: [TODO, ADD] }) },
    ],
    learned: "Yellow means someone is waiting for you. Press “Reply” to answer, and “Sorted” when it's done.",
    quiz: { ask: "You told Amaka the answer on the phone. What is left to do?", right: "Press Sorted", wrong: "Nothing, she knows now", because: "Until you press it, her task still looks stuck to everyone." },
  },
  bell: {
    title: "Read your messages",
    about: "The bell tells you what's new.",
    steps: [
      { say: "The bell has a red 2. You have two messages you haven't seen. Press the bell.", scene: mine({ bell: 2, pressBell: true, body: [TODO, ROUTER, MAP] }) },
      { say: "A blue dot means it's new. Press the first one.", scene: mine({ bell: 2, body: [TODO, ROUTER, MAP], over: { is: "menu", title: "Notifications", body: [{ is: "message", text: "Tunde Bakare commented on: Draw the network map", more: "Please add the second floor.", unread: true, press: true }, { is: "message", text: "New task: Set up the front desk router", unread: true }, { is: "message", text: "Good morning. 2 tasks today" }] } }) },
      { say: "It takes you to the right place. You can read what Tunde said. The bell shows 1 now.", why: "If you open a task yourself, its messages stop counting too.", scene: mine({ bell: 1, body: [TODO, ROUTER, MAP], over: { is: "side", title: "Draw the network map", body: [{ is: "says", who: "Tunde Bakare", text: "Please add the second floor." }, { is: "field", label: "Comments" }], buttons: [{ label: "Send" }] } }) },
    ],
    learned: "The number on the bell is what you haven't seen yet. Press a message to go to it.",
    quiz: { ask: "The bell shows 3. You read one message. What does it show now?", right: "It shows 2", wrong: "It still shows 3", because: "It only counts what you haven't seen." },
  },
  extra: {
    title: "Count work that wasn't on your list",
    about: "You did more than your tasks. Make it count.",
    steps: [
      { say: "You set up 3 more devices today. They were not on your list. Press the + next to the target.", scene: mine({ body: [HEAD, { ...DEVICES(6), pressPlus: true } as Item, TODO, ROUTER] }) },
      { say: "How many did you do? Press the box and we'll type 3.", scene: mine({ body: [HEAD, DEVICES(6)], over: { is: "window", title: "Add to Set up devices", body: [{ is: "field", label: "How many devices?", value: "1", press: true }, { is: "field", label: "What was it? (optional)" }], buttons: [{ label: "Cancel" }, { label: "Add 1 device", look: "primary" }] } }) },
      { say: "Now press “Add 3 devices”.", scene: mine({ body: [HEAD, DEVICES(6)], over: { is: "window", title: "Add to Set up devices", body: [{ is: "field", label: "How many devices?", value: "3" }, { is: "field", label: "What was it? (optional)" }], buttons: [{ label: "Cancel" }, { label: "Add 3 devices", look: "primary", press: true }] } }) },
      { say: "The target went from 6 to 9. Now you're on track.", scene: mine({ toast: "Added 3 devices", body: [HEAD, DEVICES(9), TODO, ROUTER] }) },
    ],
    learned: "Press + next to a target to count work you did that had no task.",
    quiz: { ask: "A client called. You fixed 2 devices that weren't on your list. Do they count?", right: "Yes, add them with the plus", wrong: "No, they weren't tasks", because: "Work is work. If it helps the target, count it." },
  },
  split: {
    title: "Break a big task into small ones",
    about: "Big jobs are easier in small parts.",
    steps: [
      { say: "“Plan the first day” is a big job. Press it.", scene: mine({ body: [TODO, { is: "task", name: "Plan the first day", press: true }, ROUTER] }) },
      { say: "Press “Break into smaller tasks”.", scene: mine({ body: [TODO, ROUTER], over: { is: "side", title: "Plan the first day", body: [{ is: "buttons", list: [{ label: "Done", icon: "check", look: "success" }, { label: "Start", icon: "play_arrow" }, { label: "I'm stuck", icon: "front_hand" }] }, { is: "buttons", list: [{ label: "Break into smaller tasks", icon: "add", look: "ghost", press: true }] }] } }) },
      { say: "What is the first small job? Press the box.", scene: mine({ body: [TODO, ROUTER], over: { is: "window", title: "Add a smaller task", body: [{ is: "text", text: "Part of Plan the first day" }, { is: "field", label: "What needs to be done?", press: true }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Press “Add task”.", scene: mine({ body: [TODO, ROUTER], over: { is: "window", title: "Add a smaller task", body: [{ is: "text", text: "Part of Plan the first day" }, { is: "field", label: "What needs to be done?", value: "Tell the bank staff" }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary", press: true }] } }) },
      { say: "Do it again for each small job. When all of them are done, the big one is done too.", scene: mine({ body: [TODO, { is: "task", name: "Plan the first day", notes: ["1 of 3 parts done"] }, { is: "task", name: "Order the food", notes: ["part of Plan the first day"] }, { is: "task", name: "Test the lines", notes: ["part of Plan the first day"] }] }) },
    ],
    learned: "Open a big task and press “Break into smaller tasks”. Finish the small ones, and the big one is done.",
    quiz: { ask: "You must set up a new office. What is a good first small task?", right: "Count the desks", wrong: "Set up half the office", because: "A good small task has a clear end. You can finish it today." },
  },
  result: {
    title: "Say a big step is done",
    about: "Move the goal when something good happens.",
    steps: [
      { say: "See the little flag? This task is for the goal. You worked on it for weeks. Today it came! Press it.", scene: mine({ body: [TODO, { is: "task", name: "Get the firewall", notes: ["⚑ +1 step"], press: true }, ROUTER] }) },
      { say: "Press “We got it”.", scene: mine({ body: [TODO, ROUTER], over: { is: "side", title: "Get the firewall", body: [{ is: "buttons", list: [{ label: "We got it", icon: "check", look: "success", press: true }, { label: "I'm stuck", icon: "front_hand" }, { label: "It didn't happen", look: "ghost" }] }] } }) },
      { say: "Did it happen? Yes. You can write what shows it, if you like. Press “Yes, we got it”.", scene: mine({ body: [TODO, ROUTER], over: { is: "window", title: "Did it happen?", body: [{ is: "field", label: "How many steps?", value: "1" }, { is: "field", label: "What shows it? (optional)", value: "It came today." }], buttons: [{ label: "Cancel" }, { label: "Yes, we got it", look: "primary", press: true }] } }) },
      { say: "Well done! The goal went from 3 to 4. Now your Team Lead is asked if it's right.", why: "Until they say yes, it shows “Not confirmed yet”. It still counts.", scene: { page: "Progress", title: "Progress", toast: "Well done! The goal has moved", body: [BANK(4), { is: "text", text: "Not confirmed yet. The Team Lead has been asked." }] } },
      { say: "Did a big step get done with no task for it? Then press “Add steps” on the goal.", scene: { page: "Progress", title: "Progress", body: [BANK(4, { button: { label: "Add steps", icon: "add", press: true } })] } },
      { say: "Say how many, and add it. That's all.", scene: { page: "Progress", title: "Progress", body: [BANK(4)], over: { is: "window", title: "Add to Get the bank online", body: [{ is: "field", label: "How many steps?", value: "1" }, { is: "field", label: "What was it? (optional)", value: "The wifi works now." }], buttons: [{ label: "Cancel" }, { label: "Add 1 step", look: "primary" }] } } },
    ],
    learned: "Press “We got it” on the task. No task? Open Progress and add it on the goal.",
    quiz: { ask: "You paid for the firewall. It isn't here yet. Is that step done?", right: "Not yet", wrong: "Yes, we paid for it", because: "Paying is work. The step is done when it's here." },
  },
  progress: {
    title: "Read the Progress page",
    about: "See if the team is winning.",
    steps: [
      { say: "Press “Progress”.", scene: mine({ pressNav: "Progress", body: [TODO, ROUTER, MAP] }) },
      { say: "This is the goal. The team wants to get a bank online by 10 July. It takes 8 big steps. They did 3.", why: "“On track” means the team is where it should be today.", scene: { page: "Progress", title: "Progress", body: [BANK(3)] } },
      { say: "These are the weekly targets for the whole team. Press one to see who did what.", scene: { page: "Progress", title: "Progress", body: [BANK(3), { is: "heading", text: "This week's targets" }, { is: "target", name: "Set up devices", now: 22, of: 45, unit: "devices", health: "amber", tag: "Behind", press: true }] } },
      { say: "Each person should set up 15 devices. Bola did 4. Maybe he needs help.", scene: { page: "Progress", title: "Progress", body: [{ is: "target", name: "Set up devices", now: 22, of: 45, unit: "devices", health: "amber", tag: "Behind" }, { is: "person", name: "Amaka Obi", note: "10 of 15" }, { is: "person", name: "Chioma Eze", note: "8 of 15" }, { is: "person", name: "Bola Ade", note: "4 of 15" }] } },
      { say: "Here are the people. The one who is furthest behind is at the top.", scene: { page: "Progress", title: "Progress", body: [{ is: "heading", text: "People" }, { is: "person", name: "Bola Ade", note: "1 late, 1 stuck", tag: ["Behind", "red"] }, { is: "person", name: "Chioma Eze", tag: ["Behind", "amber"] }, { is: "person", name: "Amaka Obi", tag: ["On track", "green"] }] } },
    ],
    learned: "Green is good. Yellow is a bit behind. Red is far behind. Press anything to see more.",
    quiz: { ask: "Bola did 4 of 15. What do you say to him?", right: "What's in your way?", wrong: "You must work faster", because: "There is often a reason. Find it, and you can fix it." },
  },
  give: {
    title: "Give someone a task",
    about: "Hand out a job, the clear way.",
    steps: [
      { say: "Press “New task”.", scene: mine({ pressNew: true, body: [TODO, MAP] }) },
      { say: "Say what the job is. Press the box.", why: "Make it so clear that nobody has to ask you what it means.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", press: true }, { is: "field", label: "Who will do it?", value: "You" }, { is: "choices", label: "By when?", list: [{ label: "No date", on: true }, { label: "Today" }, { label: "Friday" }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Who will do it? Right now it says you. Press it to change that.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Set up the 5 new switches" }, { is: "field", label: "Who will do it?", value: "You", press: true }, { is: "choices", label: "By when?", list: [{ label: "No date", on: true }, { label: "Today" }, { label: "Friday" }] }], buttons: [{ label: "Cancel" }, { label: "Add task", look: "primary" }] } }) },
      { say: "Press “Bola Ade”.", why: "“needs approval” means that person is in another team. Their Team Lead must say yes first.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "person", name: "Amaka Obi", note: "Network" }, { is: "person", name: "Bola Ade", note: "Network", press: true }, { is: "person", name: "Ngozi Nwosu", note: "Office", tag: ["needs approval", "amber"] }] } }) },
      { say: "By when? Press “Friday”.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Set up the 5 new switches" }, { is: "field", label: "Who will do it?", value: "Bola Ade" }, { is: "choices", label: "By when?", list: [{ label: "No date", on: true }, { label: "Today" }, { label: "Friday", press: true }] }], buttons: [{ label: "Cancel" }, { label: "Give task", look: "primary" }] } }) },
      { say: "This job is about devices. Make it count. Press “Count toward a target or goal”.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Set up the 5 new switches" }, { is: "field", label: "Who will do it?", value: "Bola Ade" }, { is: "choices", label: "By when?", list: [{ label: "No date" }, { label: "Today" }, { label: "Friday", on: true }] }, { is: "buttons", list: [{ label: "Instructions", icon: "add", look: "ghost" }, { label: "Count toward a target or goal", icon: "add", look: "ghost", press: true }] }], buttons: [{ label: "Cancel" }, { label: "Give task", look: "primary" }] } }) },
      { say: "It will add 5 devices when Bola is done. Press “Give task”.", scene: mine({ body: [TODO, MAP], over: { is: "window", title: "New task", body: [{ is: "field", label: "What needs to be done?", value: "Set up the 5 new switches" }, { is: "field", label: "Who will do it?", value: "Bola Ade" }, { is: "field", label: "What does it count toward?", value: "Set up devices" }, { is: "field", label: "How many devices?", value: "5" }], buttons: [{ label: "Cancel" }, { label: "Give task", look: "primary", press: true }] } }) },
      { say: "Bola gets a message. To check on it later, press “I gave out”.", scene: mine({ toast: "Task given to Bola Ade", body: [{ is: "choices", list: [{ label: "Mine", on: true }, { label: "My team" }, { label: "I gave out", press: true }] }, MAP] }) },
      { say: "Here are all the jobs you gave to other people. You get a message when one is done.", scene: { page: "Tasks", title: "Tasks I gave out", body: [{ is: "choices", list: [{ label: "Mine" }, { label: "My team" }, { label: "I gave out", on: true }] }, { is: "task", name: "Set up the 5 new switches", who: "Bola Ade", notes: ["+5 devices"], tags: [["Due Friday", "neutral"]] }] } },
    ],
    learned: "Press “New task”. Say what, who and by when. Then find it under “I gave out”.",
    quiz: { ask: "Which job can Bola do without asking you a thing?", right: "Set up 5 switches by Friday", wrong: "Help with the switches soon", because: "It says how many, and by when." },
  },
  late: {
    title: "Find who is late or stuck",
    about: "See who needs you today.",
    steps: [
      { say: "There is a red 2 next to the team. It means 2 tasks are late or stuck. Press it.", scene: mine({ body: [{ is: "choices", list: [{ label: "Mine", on: true }, { label: "My team", count: 2, press: true }, { label: "I gave out" }] }, MAP] }) },
      { say: "You see each person's jobs. Red ones need you. To see only the stuck ones, press “Stuck”.", scene: { page: "Tasks", title: "Team tasks", body: [{ is: "choices", list: [{ label: "To do", on: true }, { label: "Stuck", press: true }, { label: "Done" }] }, { is: "heading", text: "Bola Ade" }, { is: "task", name: "Put in the cables", state: "stuck", tags: [["Stuck, asked Ngozi", "red"]] }, { is: "task", name: "Fix the printer", tags: [["Late · 2 days", "red"]] }, { is: "heading", text: "Amaka Obi" }, MAP] } },
      { say: "Bola can't go on. Press the task to see why.", scene: { page: "Tasks", title: "Team tasks", body: [{ is: "choices", list: [{ label: "To do" }, { label: "Stuck", on: true }, { label: "Done" }] }, { is: "task", name: "Put in the cables", who: "Bola Ade", state: "stuck", tags: [["Stuck, asked Ngozi", "red"]], press: true }] } },
      { say: "Now you know what he needs. Call him, or write a comment here.", why: "It stays red until Ngozi presses “Sorted”, or Bola says he can go on.", scene: { page: "Tasks", title: "Team tasks", body: [], over: { is: "side", title: "Put in the cables", body: [{ is: "says", who: "Bola Ade asked Ngozi Nwosu", text: "Which cable can I use?" }, { is: "field", label: "Comments" }], buttons: [{ label: "Send" }] } } },
    ],
    learned: "Look for the red number. Open the red tasks, read why, and help.",
    quiz: { ask: "Two tasks are red. One is late. One is stuck. Who do you call first?", right: "The one who is stuck", wrong: "The one who is late", because: "The late one can still go on. The stuck one can't, until someone helps." },
  },
  check: {
    title: "Answer “Is that right?”",
    about: "A number went up. Check that it's true.",
    steps: [
      { say: "Amaka said the firewall is here. The goal went from 3 to 4. Do you know that it's true? Press “Yes”.", why: "4DX moves the number by itself. But only a person knows if it's true.", scene: mine({ body: [{ is: "heading", text: "Waiting for you", count: 1 }, { is: "yellow", text: "“Get the bank online” went from 3 to 4 steps. Is that right?", more: "+1 Amaka Obi: Get the firewall", buttons: [{ label: "No" }, { label: "Yes", look: "primary", press: true }] }] }) },
      { say: "Done. That one was true. Here is a new one, but you know it's not true. Press “No”.", scene: mine({ toast: "Thanks. That's confirmed", body: [{ is: "heading", text: "Waiting for you", count: 1 }, { is: "yellow", text: "“Get the bank online” went from 4 to 5 steps. Is that right?", more: "+1 Bola Ade: Show the demo", buttons: [{ label: "No", press: true }, { label: "Yes", look: "primary" }] }] }) },
      { say: "You see what moved the number. The bank hasn't seen the demo yet. Press “Not true”.", scene: { page: "Progress", title: "Progress", body: [BANK(5)], over: { is: "window", title: "Get the bank online", body: [{ is: "says", who: "Bola Ade  +1", text: "Show the demo" }, { is: "buttons", list: [{ label: "Not true", press: true }, { label: "Yes, that's right", look: "primary" }] }] } } },
      { say: "Say what's missing, so Bola knows. Then press “Send it back”.", scene: { page: "Progress", title: "Progress", body: [BANK(5)], over: { is: "window", title: "Not there yet?", body: [{ is: "field", label: "What's missing? (optional)", value: "The bank must see it first." }], buttons: [{ label: "Cancel" }, { label: "Send it back", look: "primary", press: true }] } } },
      { say: "The number went back to 4. The task is on Bola's list again, with your note.", scene: { page: "Progress", title: "Progress", toast: "Sent back. The number has gone back too", body: [BANK(4)] } },
    ],
    learned: "Press “Yes” if it's true. Press “No” to send it back or put the number right.",
    quiz: { ask: "The demo is tomorrow. 4DX says it's done. What do you press?", right: "No, not yet", wrong: "Yes, it's nearly done", because: "Nearly isn't done. Press Yes after the demo." },
  },
  goal: {
    title: "Set a goal",
    about: "Say what big thing you want.",
    steps: [
      { say: "Open Progress. Press “Set team goal”.", why: "The MD sees “Set a company goal”. It works the same way.", scene: { page: "Progress", title: "Progress", body: [{ is: "text", text: "Network team has no goal yet" }, { is: "buttons", list: [{ label: "Set team goal", icon: "flag", look: "primary", press: true }] }] } },
      { say: "What do you want to get? Press the box.", why: "Write what you want, not the work. “Get the bank online” is what you want. “Set up routers” is work.", scene: { page: "Progress", title: "Progress", body: [], over: { is: "window", title: "Set a team goal", body: [{ is: "field", label: "What are you trying to achieve?", press: true }, { is: "choices", label: "How will you know you're there?", list: [{ label: "A number gets there", on: true }, { label: "It's finished" }] }], buttons: [{ label: "Cancel" }, { label: "Set goal", look: "primary" }] } } },
      { say: "Not every goal is a number. A bank is online, or it's not. Press “It's finished”.", why: "Is it a number? Like “fix problems in 15 minutes, not 40”? Then stay on “A number gets there”.", scene: { page: "Progress", title: "Progress", body: [], over: { is: "window", title: "Set a team goal", body: [{ is: "field", label: "What are you trying to achieve?", value: "Get the bank online" }, { is: "choices", label: "How will you know you're there?", list: [{ label: "A number gets there", on: true }, { label: "It's finished", press: true }] }], buttons: [{ label: "Cancel" }, { label: "Set goal", look: "primary" }] } } },
      { say: "What are the big steps to get there? Press the box and we'll type them.", scene: { page: "Progress", title: "Progress", body: [], over: { is: "window", title: "Set a team goal", body: [{ is: "choices", label: "How will you know you're there?", list: [{ label: "A number gets there" }, { label: "It's finished", on: true }] }, { is: "field", label: "What are the big steps?", hint: "One on each line", long: true, press: true }], buttons: [{ label: "Cancel" }, { label: "Set goal", look: "primary" }] } } },
      { say: "Four steps. Each time one is done, the bar moves. We picked the last day too. Press “Set goal”.", scene: { page: "Progress", title: "Progress", body: [], over: { is: "window", title: "Set a team goal", body: [{ is: "field", label: "What are the big steps?", value: "Visit the site, Draw the design, Show a demo, Test it", long: true }, { is: "field", label: "By when?", value: "10 July" }], buttons: [{ label: "Cancel" }, { label: "Set goal", look: "primary", press: true }] } } },
      { say: "Your team has a goal. Next, say what to do every week to get there.", scene: { page: "Progress", title: "Progress", toast: "Goal set", body: [BANK(0, { of: 4 }), { is: "text", text: "No weekly targets yet." }, { is: "buttons", list: [{ label: "Add weekly target", icon: "add", look: "primary" }] }] } },
    ],
    learned: "A goal is a number to reach, or a thing to finish. It always has a last day. One goal is best.",
    quiz: { ask: "Which one is a goal?", right: "Get the bank online by July", wrong: "Show more demos to banks", because: "Demos are work. The goal is what the work is for." },
  },
  target: {
    title: "Add a weekly target",
    about: "Pick the small thing that moves the big goal.",
    steps: [
      { say: "Press “Add weekly target”.", scene: { page: "Progress", title: "Progress", body: [BANK(3), { is: "text", text: "No weekly targets yet." }, { is: "buttons", list: [{ label: "Add weekly target", icon: "add", look: "primary", press: true }] }] } },
      { say: "What will people do each week? Press the box.", why: "Pick something they can just do. You can't put a bank online in one day. But you can set up devices every week.", scene: { page: "Progress", title: "Progress", body: [], over: { is: "window", title: "Add a weekly target", body: [{ is: "field", label: "What will people do?", press: true }, { is: "field", label: "How many a week?" }, { is: "field", label: "Counted in" }], buttons: [{ label: "Cancel" }, { label: "Add", look: "primary" }] } } },
      { say: "How many a week? Press the box.", scene: { page: "Progress", title: "Progress", body: [], over: { is: "window", title: "Add a weekly target", body: [{ is: "field", label: "What will people do?", value: "Set up devices" }, { is: "field", label: "How many a week?", press: true }, { is: "field", label: "Counted in" }], buttons: [{ label: "Cancel" }, { label: "Add", look: "primary" }] } } },
      { say: "Is that 15 for each person, or for all of you? Here it's for each person. Press “Add”.", scene: { page: "Progress", title: "Progress", body: [], over: { is: "window", title: "Add a weekly target", body: [{ is: "field", label: "How many a week?", value: "15" }, { is: "field", label: "Counted in", value: "devices" }, { is: "field", label: "Target is", value: "Per person" }], buttons: [{ label: "Cancel" }, { label: "Add", look: "primary", press: true }] } } },
      { say: "Now everyone sees it on their Tasks page. It starts again from zero every Monday.", scene: { page: "Progress", title: "Progress", toast: "Weekly target added", body: [BANK(3), { is: "heading", text: "This week's targets" }, { is: "target", name: "Set up devices", now: 0, of: 45, unit: "devices", health: "red", tag: "Behind" }] } },
    ],
    learned: "Pick a thing people can just do, and how many a week. Two or three targets are enough.",
    quiz: { ask: "Which one is a good weekly target?", right: "Visit 3 sites", wrong: "Get 3 banks to say yes", because: "You can choose to visit. You can't choose what a bank says." },
  },
  approve: {
    title: "Say yes or no to another team",
    about: "Someone wants to give your people a job.",
    steps: [
      { say: "Tunde leads the network team. He wants Ngozi's help, and she is in your team. Ngozi has time. Press “Approve”.", scene: mine({ body: [{ is: "heading", text: "Waiting for you", count: 1 }, { is: "text", text: "Another team wants to give your people this task:" }, { is: "task", name: "Share the device list", who: "Ngozi Nwosu", state: "waiting", tags: [["Waiting for approval", "amber"]], notes: ["from Tunde Bakare"], buttons: [{ label: "Decline" }, { label: "Approve", look: "primary", press: true }] }] }) },
      { say: "It's on Ngozi's list now. Here is one more, but she has no time for it. Press “Decline”.", scene: mine({ toast: "Approved — it's on their list now", body: [{ is: "heading", text: "Waiting for you", count: 1 }, { is: "task", name: "Make 10 posters", who: "Ngozi Nwosu", state: "waiting", tags: [["Waiting for approval", "amber"]], notes: ["from Tunde Bakare"], buttons: [{ label: "Decline", press: true }, { label: "Approve", look: "primary" }] }] }) },
      { say: "You have to say why. We wrote it for you. Press “Decline”.", scene: mine({ body: [], over: { is: "window", title: "Decline this task", body: [{ is: "field", label: "Why?", value: "She is busy this week." }], buttons: [{ label: "Cancel" }, { label: "Decline", look: "primary", press: true }] } }) },
      { say: "Tunde gets your answer. Ngozi doesn't get the job.", scene: mine({ toast: "Declined — they've been told why", body: [TODO, ADD] }) },
    ],
    learned: "“Approve” puts it on their list. “Decline” sends it back, and you say why.",
    quiz: { ask: "Ngozi is too busy this week. But the job matters. What is best?", right: "Decline, and say when she's free", wrong: "Leave it, and say nothing", because: "A clear no lets him plan. If you say nothing, he just waits." },
  },
  meeting: {
    title: "Run the weekly meeting",
    about: "Three questions. A short call.",
    steps: [
      { say: "Open Team. The first time, you pick a day. Press “Choose a time”.", scene: { page: "Team", title: "Network", body: [{ is: "heading", text: "Weekly meeting" }, { is: "text", text: "No time chosen yet" }, { is: "buttons", list: [{ label: "Choose a time", look: "primary", press: true }] }] } },
      { say: "Pick a day and a time. Paste the link to your video call. Then press “Save”.", why: "Use the same link each week. Then nobody has to look for it.", scene: { page: "Team", title: "Network", body: [], over: { is: "window", title: "Weekly meeting", body: [{ is: "field", label: "Day", value: "Monday" }, { is: "field", label: "Time", value: "10:00" }, { is: "field", label: "Call link", value: "meet.google.com/abc" }], buttons: [{ label: "Cancel" }, { label: "Save", look: "primary", press: true }] } } },
      { say: "It's Monday. Get on the call first. Then press “Open meeting”.", scene: { page: "Team", title: "Network", body: [{ is: "heading", text: "Weekly meeting" }, { is: "text", text: "Every Monday at 10:00" }, { is: "buttons", list: [{ label: "Join call", icon: "videocam" }, { label: "Open meeting", look: "primary", press: true }] }] } },
      { say: "Press “Start meeting”. Everyone gets a message to join.", scene: { page: "Team", title: "Network weekly meeting", body: [{ is: "buttons", list: [{ label: "Join call", icon: "videocam" }, { label: "Start meeting", icon: "play_arrow", look: "primary", press: true }] }, { is: "choices", list: [{ label: "1. How are we doing?", on: true }, { label: "2. Who's stuck?" }, { label: "3. What will we each do?" }] }] } },
      { say: "One: how are we doing? Look at the goal together. Then press the next question.", scene: { page: "Team", title: "Network weekly meeting", body: [{ is: "choices", list: [{ label: "1. How are we doing?", on: true }, { label: "2. Who's stuck?", press: true }, { label: "3. What will we each do?" }] }, BANK(4)] } },
      { say: "Two: who is stuck? Bola needs to know which cable to use. Help him now, while you're all here. Then go to the last question.", scene: { page: "Team", title: "Network weekly meeting", body: [{ is: "choices", list: [{ label: "1. How are we doing?" }, { label: "2. Who's stuck?", on: true }, { label: "3. What will we each do?", press: true }] }, { is: "task", name: "Put in the cables", who: "Bola Ade", state: "stuck", tags: [["Stuck, asked Ngozi", "red"]] }] } },
      { say: "Three: what will we each do? Ask each person. Add their answer with “Give a task”.", scene: { page: "Team", title: "Network weekly meeting", body: [{ is: "choices", list: [{ label: "1. How are we doing?" }, { label: "2. Who's stuck?" }, { label: "3. What will we each do?", on: true }] }, { is: "heading", text: "Bola Ade" }, { is: "buttons", list: [{ label: "Give a task", icon: "add", press: true }] }, { is: "task", name: "Put in the cables" }] } },
      { say: "All done. Press “End meeting”.", scene: { page: "Team", title: "Network weekly meeting", body: [{ is: "buttons", list: [{ label: "Cancel meeting", look: "ghost" }, { label: "End meeting", look: "primary", press: true }] }, { is: "heading", text: "Bola Ade" }, { is: "task", name: "Put in the cables" }, { is: "task", name: "Label the cables", tags: [["Due Friday", "neutral"]] }] } },
      { say: "Switch on who came. Write notes if you like. Then press “Save & end”.", scene: { page: "Team", title: "Network weekly meeting", body: [], over: { is: "window", title: "End meeting", body: [{ is: "person", name: "Amaka Obi", came: true }, { is: "person", name: "Bola Ade", came: true }, { is: "field", label: "Notes (optional)", value: "Ngozi picks the cable today." }], buttons: [{ label: "Back" }, { label: "Save & end", look: "primary", press: true }] } } },
      { say: "It's saved. You can read it again on the Team page, under “Past meetings”.", scene: { page: "Team", title: "Network", toast: "Meeting saved", body: [{ is: "heading", text: "Weekly meeting" }, { is: "text", text: "Every Monday at 10:00" }, { is: "text", text: "Past meetings (1)" }] } },
    ],
    learned: "Start, ask the three questions, give out jobs, and end. Do it on the same day each week.",
    quiz: { ask: "Bola's problem needs a long talk. What do you do in the meeting?", right: "Pick who will help him, then go on", wrong: "Stop, and fix all of it now", because: "Two people can talk after. The whole team doesn't have to wait." },
  },
  person: {
    title: "Add a new person",
    about: "Let someone into 4DX.",
    steps: [
      { say: "Press “Add person”.", scene: { page: "Admin", title: "Admin", body: [{ is: "buttons", list: [{ label: "Add person", icon: "person_add", look: "primary", press: true }] }, { is: "person", name: "Amaka Obi", note: "Member · Network" }] } },
      { say: "Type their name. Press the box.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "window", title: "Add a person", body: [{ is: "field", label: "Full name", press: true }, { is: "field", label: "Work email" }, { is: "field", label: "Temporary password" }], buttons: [{ label: "Cancel" }, { label: "Add", look: "primary" }] } } },
      { say: "Next, their email and a first password. We filled them in. Make up your own, with 8 letters or more.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "window", title: "Add a person", body: [{ is: "field", label: "Full name", value: "Emeka Obi" }, { is: "field", label: "Work email", value: "emeka@company.com" }, { is: "field", label: "Temporary password", value: "a-first-password" }], buttons: [{ label: "Cancel" }, { label: "Add", look: "primary" }] } } },
      { say: "What can they do in 4DX? Most people are Members. Pick their team too. Then press “Add”.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "window", title: "Add a person", body: [{ is: "field", label: "Role", value: "Member" }, { is: "field", label: "Team (optional)", value: "Network" }, { is: "field", label: "Role on the team", value: "Member" }], buttons: [{ label: "Cancel" }, { label: "Add", look: "primary", press: true }] } } },
      { say: "He's in. Now tell him his email and password yourself. 4DX does not send them.", scene: { page: "Admin", title: "Admin", body: [{ is: "person", name: "Amaka Obi", note: "Member · Network" }, { is: "person", name: "Emeka Obi", note: "Member · Network" }] } },
    ],
    learned: "Add the person, then tell them their email and password yourself.",
    quiz: { ask: "You added Emeka. He says he got no email. What went wrong?", right: "Nothing. You have to tell him", wrong: "4DX lost the email", because: "4DX never sends the password. You give it to him yourself." },
  },
  team: {
    title: "Make a team",
    about: "Put people together and choose who leads.",
    steps: [
      { say: "In Admin, press “Teams”.", scene: { page: "Admin", title: "Admin", body: [{ is: "choices", list: [{ label: "People", on: true }, { label: "Teams", press: true }, { label: "Organization" }] }, { is: "person", name: "Amaka Obi", note: "Member" }] } },
      { say: "Press “New team”.", scene: { page: "Admin", title: "Admin", body: [{ is: "choices", list: [{ label: "People" }, { label: "Teams", on: true }, { label: "Organization" }] }, { is: "buttons", list: [{ label: "New team", icon: "add", look: "primary", press: true }] }] } },
      { say: "Give it a name. Press the box.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "window", title: "New team", body: [{ is: "field", label: "Team name", press: true }, { is: "field", label: "Team Lead", value: "Choose later" }, { is: "field", label: "Deputy", value: "Choose later" }], buttons: [{ label: "Cancel" }, { label: "Create team", look: "primary" }] } } },
      { say: "Tunde will lead. Chioma is his Deputy. Press “Create team”.", why: "The Deputy helps the Team Lead. When the Lead is away, the Deputy takes over.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "window", title: "New team", body: [{ is: "field", label: "Team name", value: "Network" }, { is: "field", label: "Team Lead", value: "Tunde Bakare" }, { is: "field", label: "Deputy", value: "Chioma Eze" }], buttons: [{ label: "Cancel" }, { label: "Create team", look: "primary", press: true }] } } },
      { say: "To add more people, or change who leads, press “Manage”.", scene: { page: "Admin", title: "Admin", toast: "Team created", body: [{ is: "heading", text: "Network" }, { is: "text", text: "Lead: Tunde Bakare" }, { is: "text", text: "Deputy: Chioma Eze" }, { is: "buttons", list: [{ label: "Manage", press: true }] }] } },
      { say: "Here you add people and change who does what. Press Done when you finish.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "window", title: "Network", body: [{ is: "person", name: "Tunde Bakare", tag: ["Team Lead", "dark"] }, { is: "person", name: "Chioma Eze", tag: ["Deputy", "neutral"] }, { is: "field", label: "Add someone", value: "Choose…" }], buttons: [{ label: "Done", look: "primary" }] } } },
    ],
    learned: "Each team has one Team Lead and one Deputy. Press “Manage” to change a team.",
    quiz: { ask: "The Team Lead is away for a week. Another team asks for help. Who says yes or no?", right: "The Deputy", wrong: "Nobody, until he's back", because: "The Deputy can do it too. So the work goes on." },
  },
  leaves: {
    title: "Someone leaves the company",
    about: "Close their account, keep their work.",
    steps: [
      { say: "Bola has left. Press the three dots by his name.", scene: { page: "Admin", title: "Admin", body: [{ is: "person", name: "Amaka Obi", note: "Member · Network", dots: true }, { is: "person", name: "Bola Ade", note: "Member · Network", dots: true, pressDots: true }] } },
      { say: "Press “Switch account off”.", why: "“Delete” is only for someone you added by mistake.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "menu", title: "Bola Ade", body: [{ is: "buttons", list: [{ label: "Set a new password", icon: "key", look: "ghost" }, { label: "Switch account off", icon: "person_off", look: "ghost", press: true }, { label: "Delete", icon: "delete", look: "ghost" }] }] } } },
      { say: "He has 3 tasks that are not done. Tunde will take them. Press “Switch off”.", scene: { page: "Admin", title: "Admin", body: [], over: { is: "window", title: "Switch off Bola Ade's account?", body: [{ is: "field", label: "Who takes over Bola's 3 unfinished tasks?", value: "Tunde Bakare" }], buttons: [{ label: "Cancel" }, { label: "Switch off", look: "danger", press: true }] } } },
      { say: "Bola can't sign in any more. His old work is still here. Did he come back? Press “Switch back on”.", scene: { page: "Admin", title: "Admin", toast: "Bola Ade is switched off. 3 tasks handed over", body: [{ is: "person", name: "Amaka Obi", note: "Member · Network" }, { is: "heading", text: "Switched off (1)" }, { is: "person", name: "Bola Ade" }, { is: "buttons", list: [{ label: "Switch back on", press: true }] }] } },
      { say: "Now he can sign in again. Put him back in a team if you need to.", scene: { page: "Admin", title: "Admin", body: [{ is: "person", name: "Amaka Obi", note: "Member · Network" }, { is: "person", name: "Bola Ade", note: "Member" }] } },
    ],
    learned: "Switch the account off and hand over the tasks. Nothing they did is lost.",
    quiz: { ask: "Bola leaves today with 3 jobs not done. What do you do?", right: "Switch him off, and pick who takes them", wrong: "Switch him off, and sort the jobs later", because: "Pick now, and no job gets lost." },
  },
} satisfies Record<string, Lesson>;

export type LessonKey = keyof typeof LESSONS;

/** A first day with 4DX, in the order it helps to learn things. */
export const PATHS: Record<Role, LessonKey[]> = {
  member: ["look", "finish", "add", "link", "stuck", "help", "bell", "extra", "progress"],
  deputy: ["look", "finish", "give", "link", "late", "check", "approve", "target", "meeting", "stuck", "help", "bell"],
  lead: ["look", "finish", "goal", "target", "give", "link", "late", "check", "approve", "meeting", "stuck", "help", "bell"],
  md: ["look", "progress", "goal", "target", "give", "link", "late", "check", "meeting", "finish", "help", "bell"],
  admin: ["person", "team", "leaves"],
};
/** Worth knowing later. */
export const MORE: Record<Role, LessonKey[]> = {
  member: ["split", "result"],
  deputy: ["goal", "progress", "add", "extra", "split", "result"],
  lead: ["progress", "add", "extra", "split", "result"],
  md: ["stuck", "add", "split", "result"],
  admin: ["look", "finish", "progress"],
};
