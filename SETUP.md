# Set up Habitivity on another device

## Windows or Mac

1. Download the ZIP. On Windows, right-click it and select **Extract All**. On Mac, double-click it to extract. Open the extracted **Habitivity** folder that contains `package.json`.
2. Install [Node.js 24](https://nodejs.org/) with npm. Open PowerShell or Terminal in the extracted folder.
3. Run these commands in order.

   ```sh
   npm ci
   npm run build
   npm run preview -- --host 127.0.0.1
   ```

4. Keep the terminal open. Visit [http://127.0.0.1:4173](http://127.0.0.1:4173/) in the browser on that computer. The local preview works without an account. For development with automatic refresh, use `npm run dev`.

If Windows PowerShell cannot find `npm`, use the installed command's full path. The standard installation commonly uses:

```powershell
& "C:\Program Files\nodejs\npm.cmd" ci
& "C:\Program Files\nodejs\npm.cmd" run build
& "C:\Program Files\nodejs\npm.cmd" run preview -- --host 127.0.0.1
```

## iPhone, iPad, or Android

1. Build on a computer, then serve the generated `dist/` folder from a trusted HTTPS address your phone can reach. The preview address `127.0.0.1` points to the device where you open it.
2. Open the HTTPS address in your mobile browser while online. Use the browser’s home-screen or install option where available.
3. Open the app once while online before relying on it offline. Local-mode records are stored separately in each browser. To sync them across devices, configure Google and Supabase before use.

### GitHub Pages

In the repository’s **Settings → Pages**, choose **GitHub Actions** as the source. Then run **Publish Habitivity to GitHub Pages** from the **Actions** tab on `main`. Open the HTTPS URL shown by the completed workflow on your phone. The Pages build uses local mode. GitHub plan and site visibility rules apply to private repositories.

## Optional cloud sync

Follow **Setup and deployment** in [README.md](README.md). Apply the SQL migrations in filename order, configure your own Google account as the workspace owner, and provide the two Vite settings using `.env.example` as a reference. Rebuild after configuring them. For a workspace that already has the initial migration, apply `202612080002_one_time_schedules.sql` before using specific-date schedules in cloud mode.

For GitHub Pages, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as repository variables under **Settings → Secrets and variables → Actions → Variables**. Add the published app URL, including its project path and trailing slash, to the Supabase Auth redirect allowlist. Export activity from each browser that has local records before running the Pages workflow. The export preserves a separate copy of your history and is not imported automatically.
