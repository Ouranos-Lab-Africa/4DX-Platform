# Decisions

Newest first.

- **2026-12-31. The site is awake in work hours only** (Monday to Friday, up by 7:00, until 19:00), because Cradle now shares the workspace's 750 free hours. The morning timer never started before because it wasn't on `main`, the only branch GitHub runs timers from.
- **2026-12-27. The CRM reports work under the rep who did it** (`POST /api/v1/work`), and the goal's lead is always asked if it's right, even when the key works as the MD. A deal marked won by mistake must not move a goal unseen.
- **2026-12-27. The demo company lives in the real one,** marked by ids that start with `demo-`, so it can be looked at with the real Admin account and taken out with one switch.
- **2026-12-27. The next repeating task is made when the last one is finished,** not on a timer. So missed weeks don't pile up, and it works while the free server sleeps. Whoever is late gets the next date that's still ahead.
- **2026-12-27. Results for a goal can't repeat.** Winning a client happens once. Weekly work counts toward a weekly target instead.
- **2026-12-27. The icon font holds only the icons in use** and sits inside the stylesheet. Loaded on its own, slow connections showed the icons' names as words.
- **2026-12-27. The site visits itself on work days** so the free server stays awake and reminders go out. A paid plan makes this unnecessary.
- **2026-12-30. One mailbox at a time, from Gmail or Outlook.** Gmail is for until the company allows Outlook. Linking Outlook takes its place.
- **2026-12-29. The site now visits itself day and night,** because the morning timer never started. It fits in the free hours while 4DX is the only free web service there.
- **2026-12-27. The database moved from Render to Neon,** because Render's free one is deleted after 30 days.
- **2026-12-27. Other apps act as a person,** through a key an Admin makes. So a CRM can never do more than that person could.
- **2026-12-26. The live site starts empty,** beside the first 4DX, instead of taking over its data.
- **2026-12. Offline changes wait on the device** and are sent in order. Deleting and signing in need internet, because they can't be checked later.
- **2026-12. Goals can move by themselves,** but the Lead or MD is asked to confirm. Trust in the number matters more than speed.
