# krinfo

A web application that provides a number of data from the mobile game King's Raid.

## Features

- **Hero Database**: Detailed information on heroes, including profile, skills, perks, unique weapons, unique treasures, soul weapons, splasharts, costumes, 3D models and voice lines.
- **Costume Gallery**: Browse every hero's costumes by category, such as Christmas, Halloween or Swimsuit, with 3D previews when models are enabled.
- **Artifacts & Bosses**: Comprehensive list of game artifacts and detailed boss information.
- **Team Builder**: Plan and create your ideal team compositions.
- **Softcaps**: View detailed statistics and softcap thresholds for optimized builds.
- **Stats**: Compare heroes, class perks and runes between any two versions. Details load in the selected language when a card opens. The data pipeline maintains one `comparison-index.json` per version.
- **Compare Tool**: Compare different heroes or artifacts side-by-side.
- **3D Model Viewer**: Web-based interactive 3D models of the heroes via Three.js.
- **News Feed**: Catch up with the latest King's Raid news via Steam RSS.
- **Languages**: Switch the interface and available game translations.

_Data being used includes before doomsday (Vespa) and distributed by Masangsoft (3 CBTs and the Soft Launch)._

## Getting Started

### Data and 3D Model Files

Data and illustrations are stored in [kingsraid-data](https://github.com/faberuser/kingsraid-data) (required). 3D model and audio files are in self-hosted Git servers [kingsraid-models](https://gitea.k-clowd.top/faberuser/kingsraid-models) and [kingsraid-audio](https://gitea.k-clowd.top/faberuser/kingsraid-audio) due to their large size (optional).

**By default**, only the `kingsraid-data` submodule is used to keep the repository size manageable. The models and audio submodules are optional and only needed if you want the Models and Voices features (total size ~40GB).

### Prerequisites

- [Bun](https://bun.sh/)
- Git

### Installation

Firstly, clone the repository:

```bash
git clone https://github.com/faberuser/krinfo.git
cd krinfo
```

### Default Setup

This setup includes only the required data and is suitable for most deployments:

1. Initialize basic data submodule:

```bash
git submodule update --init public/kingsraid-data
```

2. Install dependencies:

```bash
bun install
```

3. Run the development server:

```bash
bun dev
```

The Models and Voices tabs will be disabled by default.

### Full Setup (with Models & Voices)

If you want the 3D model viewer and voice lines features:

1. Clone the optional repositories:

```bash
git clone https://gitea.k-clowd.top/faberuser/kingsraid-models public/kingsraid-models
git clone https://gitea.k-clowd.top/faberuser/kingsraid-audio public/kingsraid-audio
```

2. Create environment file to enable these features:

Linux:

```bash
echo "NEXT_PUBLIC_ENABLE_MODELS_VOICES=true" > .env
```

Windows:

```bash
"NEXT_PUBLIC_ENABLE_MODELS_VOICES=true" | Out-File -FilePath .env -Encoding utf8
```

3. Install dependencies:

```bash
bun install
```

4. Run the development server:

```bash
bun dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Docker Deployment

The application can be deployed using Docker:

### Default Build

1. Build the image:

```bash
docker build -t krinfo .
```

2. Run the container:

```bash
docker run -p 3000:3000 krinfo
```

### Full Build (with Models and Voices)

To include 3D models and voices:

1. Build the image with the environment variable:

```bash
docker build --build-arg NEXT_PUBLIC_ENABLE_MODELS_VOICES=true -t krinfo .
```

2. Run the container:

```bash
docker run -p 3000:3000 krinfo
```

### Using Docker Compose

Due to GHCR limitation, Docker image only support standard version.

**To use the pre-built image (default, no build):**

```bash
docker-compose up -d
```

**To build:**

```bash
docker-compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

The application will be available at [http://localhost:3000](http://localhost:3000) (or the port specified in your environment).

### Steam Proxy

If your server cannot access Steam, set this in the Compose `.env` file or
Portainer stack environment variables, then recreate the container:

```dotenv
STEAM_NEWS_PROXY=http://192.168.1.9:1080
```

This runtime setting covers Steam RSS, the News API fallback, and news images.
Both thumbnails and images inside articles load from our server through
`/api/steam-image`. The endpoint uses the configured proxy and caches images for
24 hours. Leave the setting empty for direct connections. Use an HTTP or HTTPS
proxy URL; the proxy must be reachable from inside the container.

Static exports such as GitHub Pages keep the original Steam image URLs because
they have no server to run this endpoint.

## Balance Board

A private page at `/balance` where the sprk team proposes, approves and tracks balance changes. Only people on the team see it in
the menu, and it answers 404 until all its settings below are set. It needs a server, so the GitHub Pages export leaves it out.

1. In the [Discord Developer Portal](https://discord.com/developers/applications), open an application (the bot's works), then
   **OAuth2**. Add the redirect `https://<your site>/api/balance/callback` and copy the client ID and client secret.
2. Set these in `.env` or the Portainer stack, then recreate the container:

```dotenv
BALANCE_SITE_URL=https://krinfo.net
BALANCE_DISCORD_CLIENT_ID=
BALANCE_DISCORD_CLIENT_SECRET=
BALANCE_OWNER_IDS=
```

`BALANCE_SITE_URL` must be the address people use, because Discord returns them there. `BALANCE_OWNER_IDS` is a comma-separated
list of Discord user IDs. Everything else is set by owners on the **Members** page and applies without a restart:

- **Who can sign in**: the ID of the Discord server whose members may sign in, and optionally the ID of a role they need there.
  Until a server is set, only owners can sign in. With a role set, everyone who has it joins as an editor when they sign in. People
  an owner declined or removed stay out, and people with another role keep it.
- **Access requests**: when no role is set, new people appear here after signing in. Add them as one of these, or decline them:
    - **Viewer**: can only read.
    - **Editor**: can also propose, comment, test, and add data and tools.
    - **Approver**: can also approve, including their own changes.
- **Team**: change what someone may do, or remove them.
- **Approvals needed**: how many approvals a change needs, once before it's built and again after testing.
- **Discord posts**: the channel where epis-bot posts, and who it may ping (below).

A change needs approval twice: before it's built for the test server, and after testing, before it goes to staging and live. One
release approval covers both servers. A reported problem blocks it, and an adjustment is a new revision that starts over. Owners
can override either approval.

A change is about a hero, boss or artifact, a bugfix, or something else. In a pasted post, start a name with `Bugfix:` to make it a
bugfix. Comments can have images.

Search the board by name, text or author, and combine that with the type and stage filters. A search also finds closed changes.
In every stage, changes are grouped by the day they reached it, newest first.
Dates and times are in the viewer's time zone, except when a fight was played, which is shown as the meter saved it.

On the board, tick several changes to approve them, copy them to implement or cherry-pick, say they work in test or mark them on a server in one
go. Each change moves on its own, so the others can wait.

**Copy link** on a change copies its address. Whoever opens it must sign in and be on the team, and lands on that page
afterwards.

### Testing without signing in

Set `BALANCE_NO_LOGIN=true` in `.env` and start the site with `bun dev`. Everyone who opens it is then an owner called "Test user",
and none of the settings above are needed. Only the development server allows this; a built site (`next build`, Docker) ignores it.
The development server can be reached from your network, so others there can open the board too. What you change is saved in the
local `data/balance.sqlite3`.

### Data

The **Data** tab keeps the test results, screenshots and notes behind the changes. An entry has a title, text, images, tags and the
heroes, bosses or other items it's about; it also shows on their proposals. Paste or drop images into the form (PNG, JPEG, WebP, GIF or AVIF, up
to 10 MB each).

- Folders can contain folders. Opening one shows everything inside it, and only an empty one can be deleted.
- Search, filters and sorting are part of the address, so a filtered view can be shared.
- Tick several entries to move, tag or delete them in one go.
- Viewers can only look. Deleted entries go to the trash, where editors can restore them and approvers or owners can delete them for
  good.

### Tools

The **Tools** tab is for posts with files for testing, such as scripts or builds. Everyone on the team can download them, and
editors can post their own. Only a post's author, approvers and owners can change or delete it, and deleting is final.

Files can be of any type, up to 95 MB each, because Cloudflare's free plan stops uploads over 100 MB. A reverse proxy in front of
the site may have a lower limit of its own. Files aren't scanned for viruses.

### Meter

The **Meter** tab opens fights recorded with the KR Meter app. An editor can connect their meter and upload the fights they
pick in its list: **Connect KR Meter** makes a link to paste into the app's setup, which works once, for 10 minutes. The app gets a key
that can only upload fights for that person, and **Disconnect** stops it. Everyone on the team can open the fights; the uploader and
owners can delete them, and deleting is final. A fight uploaded again takes the place of the
earlier copy.

The tab lists 50 fights per page. Search, the filters (mode, boss, hero, result and uploader) and sorting go through all of them, and
are part of the address, so a filtered list can be shared. Files that an editor opens with
**Open logs** are uploaded too, with their name as the uploader, and need no connected meter. Viewers can't upload: only they see what they
open.

Each person can store up to 1 GB of
fights, counted packed. After that, new uploads are refused until they delete some; nothing is deleted automatically. One fight can be
at most 30 MB unpacked.

### Usage

The **Usage** tab shows how every hero is built and how much went into them, and which heroes players bring to each PvE content
and to PvP. Content with a score comes first: World Boss, Guild Conquest, Divine Punishment, Karma Dungeon and Eclipse. It reads `usage.json` in the same folder as the database (`data`), which the
game server's `server/scripts/stats/export_usage.py` writes. It lists
players by nickname, so that their heroes can be inspected in the game: keep the file private. It has no account IDs or logins.

The game server can send it every day. Make a key with `openssl rand -hex 32`, set it as `BALANCE_USAGE_KEY` here, recreate the
container, and follow `docs/usage-export.md` in the game server's repository. The key can only replace the usage data. An upload that
isn't usable is refused, and the page keeps the last one. You can also replace the file by hand; no restart is needed.

### Discord posts

[epis-bot](https://github.com/faberuser/epis-bot) can post new changes, change requests, approvals and server updates in a
channel, with buttons to vote, comment and edit. Votes follow the same rules as on the website. To connect it:

1. Make a key with `openssl rand -hex 32`. Set it as `BALANCE_BOT_KEY` for this site **and** the bot, and set the bot's
   `BALANCE_URL` to this site's address. Whoever has the key can act as anyone on the team, so keep it secret.
2. Recreate both containers.
3. On **Members**, enter the channel's ID under **Discord posts**. Pick a private channel: everyone who can see it can read the
   changes. The bot needs View Channel, Send Messages and Embed Links there.

The bot posts about 10 to 25 seconds after the last change, so that several changes become one post, and keeps its posts up to
date for 30 days. New changes to review ping the approvers but not the owners, who are pinged once a change is approved. The same goes for the release: approvers are pinged when a change works in test, owners
when its release is approved.

The bot can also mark approved changes as in test, when its `GITHUB_DEPLOY_BRANCH` is `testing`. After a successful deployment it
sends the pull requests that went with it. A change counts as deployed when one of them names its revision, such as `theo-r3`, or
has a commit that starts with its name, such as `feat: theo s2 30%`, written after that revision. Nothing is marked when a
deployment fails; the next successful one includes it. Owners can undo a wrong mark under **Correct a mistake**.

Data is kept in `data/balance.sqlite3` (the `balance-data` volume in Docker; `BALANCE_DB_PATH` overrides the path). A copy is made
in `data/backups` before each day's first change, and the last 14 are kept. They are on the same disk, so also copy them elsewhere.

Uploads are in `data/images` (Data tab and comments), `data/files` (Tools tab) and `data/meter-logs` (Meter tab). The daily copies **don't include them**, so copy
those folders too. Images and files that nothing uses any more are deleted after a day. Fights
are never deleted automatically: they stay until someone deletes them, up to 1 GB per person.

Run its tests with `bun run test:balance`.

## Environment Variables

Create a `.env` file for local usage. See `.env.example` for all available options.

### Environment Variables:

- `NEXT_PUBLIC_ENABLE_MODELS_VOICES`: Set to "true" to enable Models and Voices features (optional, default: false)
- `NEXT_PUBLIC_BASE_PATH`: Base path for the application (e.g., "/krinfo" for GitHub Pages) (optional)
- `NEXT_STATIC_EXPORT`: Set to "true" when building for static export (optional, default: false)
- `NEXT_PUBLIC_SITE_URL`: Site URL for metadata (optional)
- `STEAM_NEWS_PROXY`: Server-only HTTP/HTTPS proxy URL for Steam news and images (optional, empty connects directly; configurable at Docker runtime)
- `DOCKER_IMAGE`: Docker Compose's image, mostly for custom registry in case you want full build (optional, default: "ghcr.io/faberuser/krinfo:latest")
- `CONTAINER_NAME`: Docker Compose's container name (optional, default: "krinfo")
- `DOCKER_PORT`: Docker Compose's container port (optional, default: 3000)
