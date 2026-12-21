# Calendar

A to-do and calendar app that works on your PC and your iPhone, offline, and syncs through your own Dropbox. It costs nothing to run: no server, just GitHub Pages and a free Dropbox account.

## Set up (one time)

### 1. Register the Dropbox app

1. Go to the Dropbox App Console (https://www.dropbox.com/developers/apps) and click **Create app**.
2. Choose **Scoped access**, then **App folder**, and give it any name.
3. On the **Permissions** tab, tick `files.content.read` and `files.content.write`, then click Submit.
4. On the **Settings** tab, under **Redirect URIs**, add both of these and click Add each time:
   - `https://<your-github-username>.github.io/<your-repo-name>/` (keep the trailing slash)
   - `http://localhost:5173/`
5. Still on Settings, turn on **Allow public clients (Implicit Grant & PKCE)**.
6. Copy the **App key** from the Settings tab and paste it into `src/config.js`, replacing `REPLACE_WITH_YOUR_DROPBOX_APP_KEY`. The App key is not secret. There is no app secret anywhere in this project.

### 2. Put it on GitHub Pages

1. Create a new GitHub repository and push this project to your default branch (`main` or `master`).
2. In the repo, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Each push to your default branch runs the tests, builds the app and publishes it. Your site will be at `https://<your-github-username>.github.io/<your-repo-name>/`.

### 3. Install on your PC

Open the site in Microsoft Edge, then choose **... → Apps → Install this site as an app**. Click **Connect Dropbox** in the toolbar and approve.

### 4. Install on your iPhone

1. Open the site in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open the new Calendar icon on your Home Screen and tap **Connect Dropbox**.
4. Approve in Dropbox, copy the code Dropbox shows, go back to the app and paste it in.

After that, changes sync automatically whenever the app is open and online.

## How it works

- To-dos have a due date and a planned day. If a to-do isn't done and its planned day has passed, it rolls forward to today automatically, on every device.
- The due-date oval shows how urgent it is: solid red "Overdue" when late, red for 0-1 days left, orange for 2-3, yellow for 4-7, gray for 8 or more. Done to-dos get a neutral oval.
- Events can repeat daily, on weekdays, or on chosen days. You can change one day or this day and later.
- Printing is done from the PC (the phone has no print button). It prints the month on one landscape Letter page in a light theme.
- Offline: the app opens and works without a connection and syncs when you are back online.

## Development

```
npm install
npm test
npm run dev
```

`npm run build` produces the `dist/` folder that GitHub Pages serves.
