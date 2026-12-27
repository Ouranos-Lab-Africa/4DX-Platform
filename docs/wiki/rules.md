# Rules

## Must never break

- The new site never touches the first 4DX's database, and nothing here is pushed to `main` of the public `4DX-Platform` repo.
- Secrets live on Render's Environment page. Never in the repo, a doc or a log.
- Every query checks the person's organization and what they may see. `visibleTaskWhere` and `findVisibleTask` do it for tasks.
- A number people are judged by can always be opened to see what's behind it.
- When a number moves by itself, a person is asked if it's right.
- Database changes are migrations that only add, so the running site keeps working while the new one starts.

## How it reads

- A third grader can follow it. Short sentences, everyday words, no jargon.
- Say what to do, not only what went wrong. A button that can't be pressed yet says why (`why=` on `Button`).
- Examples come from tech sales and pre-sales.

## How it looks

- White, black and grey. Colour only when it means something: green is fine, amber is waiting or a bit behind, red needs you.
- The sign-in screen (black, dots that light up into 4DX) is settled. Leave it.
- Dark theme is chosen only in Account settings.
- Movement explains something: a pop-up grows from its button, a number rolls to its new value. All of it stops for people who ask for less motion.
- One thing to do per screen stands out. Extras are one press away.

## Before it goes live

1. `npm test`, then a type check and build in `4dx-frontend`.
2. Use the change as each role it touches, on a computer and a phone size.
3. A new thing people can do gets a line in the guide, a practice lesson and its video.
4. Read the diff once more as if someone else wrote it: who could see this who shouldn't, what happens if it's pressed twice, offline, or by someone who has left.
