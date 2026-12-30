# How it fits

`4dx-frontend/` is the whole site. It imports `server/` directly, so there is one process and no separate backend. The `app/` folder in the root is the first 4DX's backend: not used, not deployed.

## Where things happen

| To change | Look in |
| --- | --- |
| Who may give, see or approve a task | `server/access.ts`, tested in `tests/access.test.ts` |
| What happens when a task is made, finished, stuck or deleted | `server/routers/tasks.ts` |
| Tasks that repeat | `server/repeat.ts`. Called wherever a task becomes done or stops being done |
| Goals that move by themselves, and "Is that right?" | `server/goalNumbers.ts` |
| "On track" and "Behind" | `server/scoreboard.ts` |
| Notifications and emails | `server/notify.ts`, `server/mailbox.ts`, with `outlook.ts` and `gmail.ts` |
| Reminders and the morning summary | `server/schedule.ts` runs them every 5 minutes |
| Messages to other apps, and the API | `server/tellApps.ts`, `server/api.ts` |
| Error words people see | `server/plainError.ts` |
| Working without internet | `4dx-frontend/lib/offline/`. `changes.ts` must act the way the server would |
| Buttons, pop-ups, rows | `4dx-frontend/lib/ui.tsx` |
| Numbers that roll | `4dx-frontend/lib/roll.tsx` |
| Phone bar and swipes | `4dx-frontend/lib/components/phone-nav.tsx`, `lib/swipe.ts` |
| Guide, walkthroughs, practice | `4dx-frontend/lib/help/` (`guide.ts`, `tours.ts`, `lessons.ts`) |
| The demo company (add, remove, refresh) | `scripts/demo-data.ts` |
| Lesson videos | `tools/lesson-films/` |
| Icons | Use one, then run `python3 scripts/icons.py` |

## When a task is finished

`setStatus` saves it, then in this order: the goal moves (`syncTaskResult`), the big task it's part of may finish too (`syncParent`), the next repeat is made (`syncRepeat`), people are told, other apps are told. Opening it again undoes the same things. A new way of finishing a task has to do all of these.
