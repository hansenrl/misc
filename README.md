# misc

## 🍅 Pomodoro

A simple, front-end only Pomodoro timer with a to-do list ([`pomodoro/`](pomodoro/)).
Plain HTML/CSS/JS with no build step; tasks and stats are saved in `localStorage`.

- Focus, short and long break modes (25 / 5 / 15 minutes, long break after 4 focus sessions by default; change them with the ⚙ button)
- Click a task to make it the active one; finished focus sessions add a 🍅 to it
- Drag tasks to reorder them (long-press, then drag, on touch screens)
- A chime plays when a session ends; press **Space** to start or pause

Live at https://hansenrl.github.io/misc/pomodoro/

### Deploying

`.github/workflows/pages.yml` publishes the repository to GitHub Pages on every push to `main`.
One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

To run it locally, open `pomodoro/index.html` in a browser, or run `python3 -m http.server` and go to http://localhost:8000/pomodoro/.
