# Rarity: put it online for free (about 20 minutes)

## 1. Supabase (the database)
1. Create a free account at supabase.com and click **New project** (pick a region in Europe, any password).
2. When it is ready, open **SQL Editor**, paste all of `schema.sql`, and click **Run**.
3. Go to **Authentication > Sign In / Providers > Email** and turn **Confirm email** off, so friends can sign up instantly.
4. Go to **Project Settings > API** and copy the **Project URL** and the **anon public** key.

## 2. Your settings
Open `config.js` and paste those two values in place of `YOUR-PROJECT-ID...` and `YOUR-ANON-PUBLIC-KEY`.
The anon key is meant to be public: the rules in `schema.sql` protect the data.

## 3. GitHub Pages (the website)
1. Create a free account at github.com and a new **public** repository called `rarity`.
2. Click **Add file > Upload files** and drop in every file from this folder. Commit.
3. Go to **Settings > Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
4. After a minute your app is live at `https://YOUR-GITHUB-NAME.github.io/rarity/`.

## 4. Share it
Send the link. Friends create an account with email and password, pick a name and a flag, and play.
To install it like an app: on iPhone, Safari > Share > Add to Home Screen; on Android, Chrome > menu > Install app.

## Good to know
- Everything is free at this size. Photos are stored compressed in the database (around 2,500 photos fit in the free 500 MB).
- A free Supabase project pauses after a week with no activity; you can wake it from the dashboard.
- To change something later, edit the file on GitHub (pencil icon) and commit; the site updates in about a minute.
