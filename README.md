# Away in a Wager

A Christmas casino night. The telly runs the game and everyone plays in their phone browser. Nobody installs anything or signs up.

There are three pieces:

- **The game server** keeps the chips, bets and timer, and passes messages between the telly and the phones. It runs on Render, or on any computer with Node.js.
- **The host screen** is a web page on the laptop plugged into the telly. It plays the clips from YouTube, or from a folder on that laptop.
- **The phones** join by scanning the QR code on the telly.

## On the night (cloud version)

1. On the laptop, open `https://<your-render-address>/host` and enter the dealer password.
2. Every clip in the two casino games plays from YouTube, so all it needs is the internet. If you add your own video files, click **Load clips folder** and pick the folder. They play straight off the disk and nothing gets uploaded.
3. Put the browser on the telly and press **F** for full screen.
4. Everyone scans the QR code. It works on Wi-Fi or mobile data.
5. Press **Space** for each next step, or click the gold button. **S** opens the dealer settings, **H** holds a countdown, **M** mutes. The buttons fade when the mouse is still.

Open the host screen a couple of minutes before people arrive. Render's free plan naps after 15 minutes without traffic and takes about a minute to wake up. Once the host screen is open, it pings the server every minute to keep it awake.

If the server restarts mid-game, the host screen offers to restore the game. It keeps a copy of everyone's chips. Phones wait on a "Hang tight" screen and reconnect by themselves.

## Home version (no internet needed)

Double-click **START.bat** on a Windows PC with Node.js installed. Phones on the same Wi-Fi scan the QR code.

- The first time, Windows Firewall asks about Node.js. Tick **Private networks** and click **Allow**.
- Set the Wi-Fi network to **Private** in Windows settings.
- The host screen is `http://localhost:7777`.

## How a clip plays

The game runs itself from Start to the winner. Nobody has to press anything on the laptop: the title card shows, the clip rolls, it freezes, bets open, and once everyone's locked in the rest of the clip plays. Payouts land and the next one starts. There's a chip count at the end of each round, and that moves on by itself too. Press **Hold** to stop any countdown, or any button to take over. Set `"autoFlow": false` in `config.json` to drive every step by hand.

Typed answers get judged by Claude (Haiku 5.5) when `ANTHROPIC_API_KEY` is set on the server. The host sees each verdict with a one-line reason and has 10 seconds to overrule before it pays out. With no key, or if the API doesn't answer, the host ticks ✓ or ✗ by hand. It's capped at 100 calls per server run.

### Step by step

1. Play the clip. It freezes at the pause point and bets open on the phones.
2. Everyone picks or types an answer and locks in a bet.
3. Bets close when everyone has locked in or the timer runs out. Anyone who didn't lock in pays the ante with no answer.
4. Reveal plays the rest of the clip. Button clips score themselves. Typed clips go to a judging screen where you tick ✓ or ✗, then pay out. **Undo payout** fixes a mis-tick.

**Scoring:** right answers win their stake × (wrong ÷ right), capped at 3× and never less than 0.5×, so being right always pays something. Wrong answers lose their stake. Everyone starts with 100 chips and the ante is 5. Nobody can go all in until a clip marked `"finale": true`, which is the last clip of each game. Lose your last chip and the house sends a care package straight away: 15% of whatever the leader's got, and never less than 10 (`carePackage` and `carePackageMin` in `config.json`, 0 turns it off). It comes from the house, so the leader doesn't lose anything. You also get a badge, **The Peasant**, next to your name on the telly and every phone until the game's over. There's no package after the last clip.

## The running order

`show.json` is Game One, `show-2.json` is Game Two and `show-3.json` is Game Three, each with its own clips, questions, pictures, race and prompts. Switch between them with the buttons in the lobby, or in the dealer settings. Each file lists the rounds in the order they're played, and `vo` is what the voiceover says over the title card. Each round gets a title card, and the dealer settings (**S**) have a **Play round** button for every one, so any round can be tested on its own.

- **Quick Fire** (`quickfire.json`): the subject shows, everyone bets blind (max 20 chips), then the question drops with 15 seconds to tap an answer. It runs itself from question to question. `take` sets how many questions get played.
- **Clip rounds** (`clips.json`): `ids` picks the clips and their order, or leave it out to pull every clip with that `round` name. `banner` is the line on screen when the clip freezes.
- **Fast Blackjack** (`"type": "blackjack"`): a quick hand between rounds. Everyone bets (max 25) or sits out, plays hit, stand or double on their phone, then the dealer draws to 17 on the telly. Blackjack pays 3 to 2. It isn't numbered as a round, and `hands` sets how many hands it plays.
- **The Race** (`"type": "race"`): a real race. The card shows every runner's silks, jockey and starting price, everyone backs one (one owner each, first come first served, max 20 chips), then the footage plays with your horse pinned to the bottom of the screen. A winner pays its real odds, up to 100 chips (`raceMaxWin`). Second place gets the stake back. `runners` holds the names, prices and silks, `result` is the finishing order by cloth number, and `video` is the YouTube clip. Game One is Brighton, 8 July 2025. Game Two is Worcester, 7 October 2021. Leave out `video` and it draws a cartoon race instead.
- **Roulette** (`"type": "roulette"`): everyone picks five numbers and one bet. The wheel spins three times on the same five, and each hit pays three times the bet. Anyone who doesn't pick gets five from the croupier.
- **Higher or Lower** (`"type": "hilo"`): up to five cards. Every right call bumps up the winnings (0.5×, 1×, 2×, 3×, 5×) and you can take the money any time after the first. One wrong and the bet's gone. A matching card counts as right.
- **Mystery Picture** (`pictures.json`): a blurry landmark, face or object that comes into focus over 20 seconds. Call it straight away and it pays 3×, sliding down to 1× when it's clear. The pictures are in `public/pictures/<id>.jpg`, with credits in `pictures.json`.
- **Selfie** (`selfies.json`): the phone opens its camera, everyone sends a photo, Claude picks a winner and roasts the rest, and the bank pays the winner 25 chips. Each prompt has a `brief` telling Claude what to reward. The photos only live in the server's memory, get sent to Claude for judging, and are deleted as soon as the prompt's over. With no API key, the dealer taps the winning photo.

## Say Cheese

`show-cheese.json` is the odd one out: photos only, no betting, its own yellow look. Pick it with the buttons in the lobby. Chips and cheese are kept apart, so swapping games never touches the other score.

Five rounds, three photos each. The best photo gets 3 cheeses, the runner-up gets 1, and the very last photo is worth double. The rounds are set by `mode`:

- `scene`: a situation to act out.
- `hunt`: find an object and act out a film scene with it. Nobody sees what to find until the clock starts. The first proper photo in gets 2 extra.
- `animal`: impressions.
- `copy`: match a painting. The pictures are in `public/cheese/<id>.jpg`, and Claude gets shown the painting too.
- `after`: a before is shown, everyone poses the after, then it's revealed. Films play from Wikimedia Commons, and if they won't load there's a still in `public/cheese/`.

To change a prompt, edit `prompt` and `brief` (what Claude rewards) in `show-cheese.json`. `seconds` is how long each round gives people. There's a spare before-and-after (a sneeze from 1894) under `spares`.

The paintings and films are all out of copyright: Joseph Ducreux (1783), Gustave Courbet (1843-45), Adriaen Brouwer (about 1636), *Fred Ott's Sneeze* (1894), *The Big Swallow* (1901) and *A Trip to the Moon* (1902). The mice are home-made. The Bagel Fat One font is under the SIL Open Font License.

## Clips

- `clips.json` lists the clips. Each one has a `file` name, timings (`in`, `pause`, `out`, where `"End"` means the end of the video), the caption, the hint title and the answer.
  - For buttons, use `"type": "choice"` with `options` and `answer` (0 = A).
  - For typed answers, use `"type": "open"` with `answerText` and a `judging` guide.
- Name each video after its `file` entry, for example `WHN-01.mp4`, and keep them all in one folder on the laptop.
- **YouTube clips** have a `yt` id instead of a `file`, plus `aspect` (width ÷ height), `len` (its length in seconds) and `credit`. They play in YouTube's own player. If one's been taken down, the game skips it. If YouTube puts an advert on first, the game waits for it and lets you click Skip. Being signed in to YouTube Premium in that browser gets rid of them.
- There are 25 spare YouTube clips in `clips.json`, enough for a fourth game: any `id` that isn't in a show file. To use one, put its `id` in a round's `ids`.
- `sound` is for silent footage: `{"name": "collapse", "at": 10.85}` plays `public/media/collapse.mp3` that many seconds into the clip.
- **TEST-00** is a made-up test clip that ships with the game.
- **Getting the videos:** double-click **DOWNLOAD-CLIPS.bat** on a Windows PC. This one's only needed for the first nine clips, which aren't in the running order any more. It grabs every clip on `clips-to-download.csv` into the `clips` folder, already named right. The list comes fresh from this repo each run, and clips you already have are skipped. The first run fetches yt-dlp and ffmpeg into a `tools` folder next to it, so nothing gets installed on the PC.
- `config.json` holds the starting chips, ante, multiplier cap, bet timer and buy-in.

## Voiceover, sound and backgrounds

- **Voiceover:** set `ELEVENLABS_API_KEY` on the server and a voice reads the rounds, captions, options, questions and answers. Pick the voice in dealer settings, then press **Record** to get every known line ready before the night. Lines are kept in that laptop's browser, so each one's only paid for once. A full game is about 5,000 characters. `voMaxChars` in `config.json` caps what one server run can spend. The key never reaches the browser. The words live in `public/lines.js` and in each show file.
- **No key?** Dealer settings can use the laptop's own voice instead, or nobody.
- **Sound effects and music** are in `public/media`. The tunes are Deck the Halls, God Rest Ye Merry Gentlemen and the William Tell gallop, all out of copyright, arranged for this game.
- **Backgrounds** are drawn live (`public/scenes.js`). To use a real looping video instead, drop it in `public/scenes` with the name in that folder's README.
- **Fonts:** Shrikhand and Bricolage Grotesque, both under the SIL Open Font License 1.1.

## Deploying to Render

`render.yaml` sets everything up. In Render, go to **New → Blueprint**, pick this repo, and set **HOST_PASSWORD** when it asks. That's your dealer password.
