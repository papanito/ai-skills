---
name: ringtone-forge
description: Turn a described sound into a ringtone, notification or alarm — interview for the specifics, find the clip on YouTube with yt-dlp, then trim, normalize and export it with ffmpeg.
---

# Ringtone Forge

Build a usable audio asset — ringtone, notification or alarm — from a description
or a YouTube link. The work is equal parts **interview**, **source selection**,
**clip surgery** and **verification**: a technically valid file that starts in the
wrong bar is a failed result.

This skill extends the `ytdl-mp3` alias from the user's shell-helper library
(`~/.local/share/zinit/plugins/papanito---shell-helper-library/media.sh`) and
uses the existing `~/Media/Ringtones` and `~/Media/Notifications` collections as
the destination. It does not depend on that alias — it calls `yt-dlp` and
`ffmpeg` directly, so it also works in non-interactive shells.

## Non-negotiables

1. **Interview first, download second.** Do not search or download until the
   kind, target device, sound identity, clip moment and length are known.
2. **Never auto-pick a video.** Present candidates and let the user choose. A
   remix, a live cut or a lyric video with spoken intro is a wrong answer even
   when the title matches.
3. **Never invent a timestamp.** No listening access means the user confirms the
   moment by preview. If they cannot name one, generate short previews of
   plausible windows and ask.
4. **Stage samples, accept last.** Render candidates into a staging directory,
   play them, and let the user choose. Nothing lands in `~/Media/Ringtones` or
   `~/Media/Notifications` until `accept` moves an approved file there.
5. **Do not overwrite.** Refuse an existing destination file unless the user
   explicitly agrees to replace it (`--force`).
6. **Personal use only.** The result is for the user's own device. Do not
   publish it, upload it, or bundle it into anything distributed.

## The interview (mandatory)

Ask **once, in one batch**, with the recommended default marked. Do not drip
questions across several turns. If the user already supplied an answer, skip it.

### Phase A — blocking (cannot search or cut without these)

| # | Question | Why it matters | Default |
| :-- | :--- | :--- | :--- |
| A1 | **What is it for?** Ringtone, notification/message tone, alarm, or another app sound? | Sets length, fade and loudness profile. | ringtone |
| A2 | **Which device/app plays it?** Android, iPhone, Signal, GNOME/desktop, watch, other? | Sets the container/codec and the install path. | Android |
| A3 | **What is the sound?** Exact `artist - title`, a lyric line, a hummed description, a genre/mood, or a YouTube URL. | The search query. | — |
| A4 | **Which moment?** Intro, first chorus, the drop, "right after the intro", or an exact `mm:ss`. | The trim window; the most common failure. | first chorus |
| A5 | **How long?** Seconds or `mm:ss`. | Ringtone loops, notification must be short. | see defaults |

### Phase B — polish (offer defaults, do not interrogate)

| # | Question | Default |
| :-- | :--- | :--- |
| B1 | Fade in / fade out? Or seamless loop (`--loop-safe`)? | 0.3 s in / 1.5 s out for a ringtone; 0.05 s / 0.4 s for a notification |
| B2 | Mono or stereo? | mono (phone speakers are mono; smaller file) |
| B3 | Loudness target? | −16 LUFS ringtone, −15 LUFS alarm; notifications peak-normalized to −3 dBFS |
| B4 | File name? | slug of the source title, e.g. `around-the-world.ogg` |
| B5 | Format? | `ogg` for Android; `m4a` for iPhone; `mp3` if the target is picky |

When the wish is vague ("something retro and sci-fi", "a calm chime"), turn it
into **3–5 discriminators** before searching: genre/era, instrument, mood,
reference track/artist, and whether vocals are wanted. Read them back to the
user in one line, then search.

## Workflow

### 1. Preflight

```bash
command -v yt-dlp ffmpeg ffprobe
```

All three must exist. If `yt-dlp` is missing, stop and report it; do not
substitute a random website or a downloader that needs an API key.

### 2. Resolve the source

Exact title or URL — search and show a table, never guess:

```bash
<skill-dir>/ringtone-forge.sh search "the police every breath you take" 5
```

The helper prints `Title | Channel | Duration | URL`, one candidate per line.
Present them as a numbered table and ask which one. Prefer, in order: official
artist upload / "official audio", a clean studio version, then a high-view
lyric video **without** a spoken intro. Avoid live, cover, remix, nightcore and
8-hour loops unless the user asked for exactly that.

For a lyric or mood description, search the distinctive phrase and the artist
separately and compare.

### 3. Render into staging

```bash
<skill-dir>/ringtone-forge.sh make \
  --url "https://www.youtube.com/watch?v=…" \
  --start 0:58 \
  --duration 30 \
  --kind ringtone \
  --name "around-the-world" \
  --format ogg \
  --out /tmp/ringtone-auditions/around-the-world
```

`--query "…" --pick 2` resolves the source in the same call when the user has
already chosen a search result. `--source /path/file.mp3` works for a local
file (useful for re-cuts). Always give `--out` a staging path while exploring;
omitting it writes straight into the destination, which is only correct for a
single already-approved cut.

What the helper does:

1. Downloads best audio with `yt-dlp` into a temp dir (deleted afterwards).
2. Seeks `--start` and limits `--duration`, clamped to the real source length.
3. Normalizes (EBU R128 `loudnorm` for ringtone/alarm, peak-normalize for short
   notifications) and resamples to 48 kHz.
4. Applies the fades (or 50 ms loop-safe edges), strips metadata, encodes.
5. Verifies the rendered file and reports duration, codec, loudness and peak.

### 4. Audition multiple samples

When more than one cut could work — several intro windows, a scene with
dialogue plus a clean SFX — render and play them together:

```bash
<skill-dir>/ringtone-forge.sh audition \
  --source /tmp/ringtone-de/intro.wav \
  --at "0:00,0:05,0:10,0:15" \
  --duration 3 --kind notification --format ogg \
  --name cosmo-und-wanda-intro --play
```

- `--at "t1,t2,…"` uses absolute starts; `--offsets "0,1.5,3"` is relative to
  `--start` (that is also the default).
- Samples are numbered and written to
  `/tmp/ringtone-auditions/<name>-<timestamp>/` unless `--out` is given.
- `--play` plays them in sequence with a label before each one. Confirm what the
  user actually heard; do not claim a sample is right on their behalf.
- A `--url`/`--query` source is downloaded once, not once per sample.
- Ask which sample(s) to keep. Multiple selections are valid for a set of
  notification tones.

When the moment is unknown, use the same staging loop with three probes and have
the user pick. For a sound effect buried in a scene (a sparkle, a poof, a
doorbell), locate the moment before cutting:

1. Build a one-frame-per-second contact sheet and look at it:
   `ffmpeg -i scene.mp4 -vf "fps=1,scale=320:-1,tile=5x6" -frames:v 1 contact.png`.
   Tile order is row-major, so tile *n* is second *n*.
2. Rank transient/shimmer energy around each visible event, e.g.
   `highpass=f=6000,astats=metadata=1:reset=1` printed through
   `ametadata=print:file=-`; high-frequency peaks mark wand waves and sparkles.
3. Cut 3-second probes around the top two or three candidates and let the user
   choose. Scene audio usually contains dialogue — a clean SFX-only source is
   better when one exists, or use `--highpass`, `--vocal-cut` and `--treble` to
   thin the voice while keeping the sparkle.

For a spoken quote, do not guess the line from the title. Fetch the auto-captions
and read the timestamps:

```bash
yt-dlp --skip-download --write-auto-subs --sub-langs "de.*" --sub-format vtt \
  -o "/tmp/quote.%(ext)s" "https://www.youtube.com/watch?v=…"
grep -n -i "elfen\|zauberpaten\|wunsch" /tmp/quote.de.vtt
```

The cue ranges then give exact start points for 2–3 s quote samples.

### 5. Accept only the chosen sample(s)

```bash
<skill-dir>/ringtone-forge.sh accept \
  /tmp/ringtone-auditions/cosmo-und-wanda-intro-…/cosmo-und-wanda-intro-01.ogg \
  --kind notification \
  --name cosmo-und-wanda-intro-00
```

`accept` verifies the file, **moves** it into the kind's destination
(`~/Media/Notifications` for a notification, `~/Media/Ringtones` for a ringtone
or alarm), and refuses to replace an existing file without `--force`. Rejected
samples stay in staging; never move them "just in case". Delete staging only
after the user is done comparing.

### 6. Preview and iterate

```bash
<skill-dir>/ringtone-forge.sh preview /tmp/ringtone-auditions/…/sample.ogg
```

Play it for the user or ask them to play it. Then adjust exactly one thing at a
time — start offset, duration, fade, filtering or loudness. A wrong start is not
fixed by a different fade.

### 7. Verify before handing over

`make` and `accept` already print the verification block; re-run it explicitly
after a manual edit:

```bash
<skill-dir>/ringtone-forge.sh verify ~/Media/Notifications/cosmo-und-wanda-intro-00.ogg
```

Check and report:

- duration matches the request (within ~0.2 s);
- codec/sample rate/channels are what the target accepts;
- integrated loudness near the target and true peak ≤ −1 dBTP;
- no long leading silence (a ringtone must attack immediately);
- file size is sane for a phone (a 30 s Ogg is tens to a few hundred KB).

## Defaults by kind

| Kind | Length | Fade in | Fade out | Loudness | Accept destination |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ringtone` | 30 s | 0.3 s | 1.5 s | −16 LUFS | `~/Media/Ringtones` |
| `notification` | 3 s | 0.05 s | 0.4 s | peak −3 dBFS | `~/Media/Notifications` |
| `alarm` | 20 s | 0.2 s | 0.5 s | −15 LUFS | `~/Media/Ringtones` |

## Format and target matrix

| Target | Recommended | Notes |
| :--- | :--- | :--- |
| Android | `ogg` (Vorbis) or `mp3` | Drop into `~/Media/Ringtones` / `~/Media/Notifications`; copy to the phone or push with `adb` when available. Android loops ringtones. |
| iPhone | `m4a` (AAC) | iOS needs the file in the Files app / Finder or a GarageBand import; it cannot be set straight from a downloaded file. Say so instead of pretending. |
| Signal | `ogg`/`mp3` short | Signal uses its own notification sounds; on Android the file must be selected through the app's settings. |
| GNOME / desktop | `ogg` | Pair with a `paplay`/`pw-play` command in the notification settings. |
| Smartwatch | `mp3`, mono, ≤ 10 s | Watch storage and codec support are narrower; keep it small. |

## Loop-safe ringtones

Android repeats the ringtone until answer. A 1.5 s fade-out followed by a 1.5 s
fade-in is audible as a hole in the loop. Use `--loop-safe` when the user wants
an uninterrupted loop: it applies 50 ms de-click edges instead, but the clip must
still **start and end on a musical boundary**. If the chosen window ends
mid-phrase, move the end rather than fading it away.

## Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `yt-dlp` 403 / "Sign in to confirm" | YouTube bot check, age/region gate | update `yt-dlp`; use an official audio upload or the user's cookies (`--cookies-from-browser`) only with consent |
| Starts with a spoken intro or silence | wrong moment / lyric-video intro | move `--start` later; inspect with `verify` for leading silence |
| Cuts off the last note | duration ends at source end or too early | lengthen `--duration`, then fade out |
| Too quiet on the phone | peak below target / mono downmix | re-cut at the target loudness; do not just raise `volume` past 0 dBFS |
| Audible click at the loop point | hard cut | `--loop-safe`, or move the boundary |
| File ignored by the phone | unsupported container or wrong folder | use `ogg`/`mp3` and the Ringtones/Notifications folder |
| `ffplay` fails in a headless shell | no audio device | verify with `ffprobe` and hand the file over; do not fake a preview |

## Done when

- [ ] The user confirmed kind, target, sound, moment and length.
- [ ] A specific video (or local file) was chosen by the user, not auto-picked.
- [ ] The output plays the intended moment, with the requested fades/loop.
- [ ] `verify` shows the expected duration, codec, channels and loudness.
- [ ] Samples were auditioned; only the accepted file(s) were moved into `~/Media/…`.
- [ ] The final path, format and settings are reported in one short summary.
