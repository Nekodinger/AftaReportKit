# Afta Report Kit

Course 360-style dashboard for the classes Mr Afta teaches on EduNav:
STEAM Grade 11 (Oxford, Harvard, Stanford, Cambridge, MIT) and Physics Grade 12 (Science 1 and Science 2).

- **Ringkasan**: all courses, totals of empty tasks and marks below 80, students with the most unfinished work.
- **Per course**: status band, attendance / report mark / task tiles, findings, follow-up list (from EduNav Course 360), student table, mark heat map, assessment table, recap.
- **Rekap tugas**: every student's empty tasks and marks below 80 (or below KKM 75), filter per class, copy a ready-to-send chat message.
- **Insight siswa**: click any student for report mark vs record, trend, attendance, strongest tasks, weakest category and the to-do list.

## Live data from EduNav

Set these environment variables in Vercel (Settings → Environment Variables), then redeploy:

| Name | Value |
|---|---|
| `EDUNAV_USERNAME` | EduNav username of the teacher |
| `EDUNAV_PASSWORD` | EduNav password of the teacher |
| `EDUNAV_COURSES` | optional, comma-separated course ids; empty = find the Grade 11 and 12 courses automatically |

When they are set, `/api/data` signs in to EduNav, reads Course 360 and the gradebook of each course, and keeps the result for 5 minutes. The **Perbarui** button forces a fresh read. If EduNav cannot be reached, the encrypted snapshot below is shown instead.

## Security

- The password lives only in the Vercel environment variable `APP_PASSWORD`.
- Student data is stored **encrypted** (AES-256-GCM, key derived with scrypt from `APP_PASSWORD`) in `api/_payload.js`, so the repository never contains readable student data.
- `/api/data` returns the decrypted data only to a session cookie (HttpOnly, Secure, SameSite=Strict, 7 days) issued by `/api/login`.
- Pages are `noindex` and cannot be framed.

If you change `APP_PASSWORD`, re-encrypt the data with the new password (below), otherwise the data cannot be opened.

## Update the data

1. Export a new snapshot from EduNav into `raw/data.json` (same format, ignored by git).
2. `APP_PASSWORD=yourpassword SNAPSHOT=2027-01-10T08:00:00+07:00 npm run encrypt`
3. Commit `api/_payload.js` and push. Vercel redeploys automatically.

## Local preview

```
APP_PASSWORD=yourpassword npm run dev
# open http://localhost:3000
```

## Deploy

Vercel project with no framework, output directory `public`, and environment variable `APP_PASSWORD`.
No dependencies and no build step.
