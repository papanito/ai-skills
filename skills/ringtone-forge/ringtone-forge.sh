#!/usr/bin/env bash
# ringtone-forge.sh — search YouTube, fetch one clip, and export a ringtone,
# notification or alarm. Companion to SKILL.md in this directory.
#
#   ringtone-forge.sh search "<query>" [count]
#   ringtone-forge.sh audition --source FILE|--url URL [--at "t1,t2"] [options]
#   ringtone-forge.sh accept FILE [--kind KIND] [--name NAME]
#   ringtone-forge.sh make --url URL|--query "…"|--source FILE [options]
#   ringtone-forge.sh verify FILE
#   ringtone-forge.sh preview FILE
#
# Requires: yt-dlp (only for search/--url/--query), ffmpeg, ffprobe.
# No aliases, no interactive prompts, no YouTube API key.

set -euo pipefail

PROG=${0##*/}
RINGTONES_DIR=${RINGTONES_DIR:-$HOME/Media/Ringtones}
NOTIFICATIONS_DIR=${NOTIFICATIONS_DIR:-$HOME/Media/Notifications}
TARGET_PEAK=-3.0

WORKDIRS=()
cleanup() {
  local d
  for d in "${WORKDIRS[@]}"; do rm -rf "$d"; done
}
trap cleanup EXIT

die() { printf '%s: error: %s\n' "$PROG" "$*" >&2; exit 1; }
warn() { printf '%s: warning: %s\n' "$PROG" "$*" >&2; }
need() { command -v "$1" >/dev/null 2>&1 || die "missing dependency: $1"; }

usage() {
  cat <<'EOF'
Usage:
  ringtone-forge.sh search "<query>" [count]     List YouTube candidates.
  ringtone-forge.sh audition [options]           Render several samples into a
                                                 staging dir and optionally play
                                                 them; nothing lands in ~/Media.
  ringtone-forge.sh accept FILE [options]        Move an accepted sample into
                                                 ~/Media/Ringtones|Notifications.
  ringtone-forge.sh make [options]               Download/cut/normalize/export.
  ringtone-forge.sh verify FILE                  Probe duration/codec/loudness.
  ringtone-forge.sh preview FILE                 Play through ffplay/pw-play.

audition options:
  --at "t1,t2,…"        Absolute start times for each sample.
  --offsets "d1,d2,…"   Offsets from --start (default 0,1.5,3).
  --play                Play every rendered sample in sequence.
  --out DIR             Staging directory (default /tmp/ringtone-auditions/<name>).
  All make options (--source, --url, --duration, --kind, --format, …) apply.

accept options:
  --kind KIND           ringtone | notification | alarm (default notification).
  --name NAME           Final basename (default: the sample's basename).
  --force               Replace an existing file in the destination.

make options:
  --url URL             YouTube (or yt-dlp-supported) URL.
  --query "text"        Resolve the query, then take the --pick-th result (default 1).
  --pick N              Which search result to use with --query (default 1).
  --source FILE         Use a local audio/video file instead of downloading.
  --start TIME          Start offset, seconds or mm:ss / hh:mm:ss (default 0).
  --duration TIME       Clip length, seconds or mm:ss (default by kind).
  --kind KIND           ringtone | notification | alarm (default ringtone).
  --name NAME           Output basename (default: source title slug).
  --format FMT          ogg | mp3 | m4a (default ogg).
  --out DIR             Destination directory (default by kind).
  --fade-in SEC         Fade-in length (default by kind).
  --fade-out SEC        Fade-out length (default by kind).
  --loop-safe           Use 50 ms de-click edges instead of long fades.
  --lufs N              Loudness target for ringtone/alarm (default by kind).
  --channels mono|stereo  Output channels (default mono).
  --highpass HZ         Keep content above HZ (isolate sparkle/shimmer).
  --lowpass HZ          Keep content below HZ.
  --treble DB           High-shelf boost at 8 kHz (e.g. 4).
  --vocal-cut           Stereo center-cancel to reduce centered dialogue.
  --no-normalize        Skip loudness/peak normalization.
  --force               Overwrite an existing output file.
  --dry-run             Print the ffmpeg command without running it.
  -h, --help            This help.
EOF
}

slugify() {
  printf '%s' "${1:-sound}" |
    tr '[:upper:]' '[:lower:]' |
    sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//' |
    cut -c1-60
}

to_seconds() {
  awk -v v="$1" 'BEGIN{
    n = split(v, a, ":")
    if (n == 1) s = a[1] + 0
    else if (n == 2) s = a[1] * 60 + a[2]
    else s = a[1] * 3600 + a[2] * 60 + a[3]
    printf "%.3f", s
  }'
}

probe_duration() {
  ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$1"
}

cmd_search() {
  need yt-dlp
  local query=${1:-} count=${2:-5}
  [[ -n $query ]] || die "usage: $PROG search \"<query>\" [count]"
  yt-dlp --flat-playlist --no-warnings --ignore-errors \
    --print "%(title)s | %(channel)s | %(duration_string)s | %(webpage_url)s" \
    "ytsearch${count}:${query}"
}

measure_loudness() {
  # Measures the finished file (ebur128 summary), not a loudnorm prediction.
  ffmpeg -nostdin -hide_banner -i "$1" \
    -af ebur128=peak=true -f null - 2>&1 |
    awk '/Summary:/ {buf=""} {buf = buf $0 "\n"} END {printf "%s", buf}' |
    sed -n '/Integrated loudness:/,/Peak:/p'
}

verify_file() {
  local file=$1
  [[ -f $file ]] || die "no such file: $file"
  need ffprobe
  printf 'file: %s\n' "$file"
  printf 'size: %s\n' "$(du -h "$file" | cut -f1)"
  ffprobe -v error \
    -show_entries format=duration,bit_rate:stream=codec_name,sample_rate,channels,channel_layout \
    -of default=nw=1 "$file"
  printf '%s\n' '--- loudness ---'
  measure_loudness "$file"

  local lead
  lead=$(ffmpeg -nostdin -hide_banner -i "$file" \
    -af silencedetect=noise=-50dB:d=0.1 -f null - 2>&1 |
    awk '/silence_start: 0(\.0+)?$/ {found=1} /silence_end:/ {if (found) {print $5; exit}}')
  if [[ -n $lead ]] && awk -v e="$lead" 'BEGIN{exit !(e > 0.15)}'; then
    warn "leading silence of ${lead}s — trim the start so the sound attacks immediately"
  fi
}

play_file() {
  local file=$1
  if command -v ffplay >/dev/null 2>&1; then
    ffplay -nodisp -autoexit -loglevel error "$file" || warn "ffplay could not open an audio device"
  elif command -v pw-play >/dev/null 2>&1; then
    pw-play "$file"
  elif command -v paplay >/dev/null 2>&1; then
    paplay "$file"
  else
    die "no player found (ffplay, pw-play or paplay); verify the file instead"
  fi
}

cmd_preview() {
  local file=${1:-}
  [[ -f $file ]] || die "no such file: $file"
  play_file "$file"
}

cmd_make() {
  local url="" query="" pick=1 source="" start="0" duration="" kind="ringtone"
  local name="" format="ogg" out="" fade_in="" fade_out="" loop_safe=0 lufs=""
  local channels="mono" dry=0 force=0 normalize=1
  local highpass="" lowpass="" treble="" vocal_cut=0

  while (($#)); do
    case $1 in
      --url) url=$2; shift 2 ;;
      --query) query=$2; shift 2 ;;
      --pick) pick=$2; shift 2 ;;
      --source) source=$2; shift 2 ;;
      --start) start=$(to_seconds "$2"); shift 2 ;;
      --duration) duration=$(to_seconds "$2"); shift 2 ;;
      --kind) kind=$2; shift 2 ;;
      --name) name=$2; shift 2 ;;
      --format) format=$2; shift 2 ;;
      --out) out=$2; shift 2 ;;
      --fade-in) fade_in=$2; shift 2 ;;
      --fade-out) fade_out=$2; shift 2 ;;
      --loop-safe) loop_safe=1; shift ;;
      --lufs) lufs=$2; shift 2 ;;
      --channels) channels=$2; shift 2 ;;
      --highpass) highpass=$2; shift 2 ;;
      --lowpass) lowpass=$2; shift 2 ;;
      --treble) treble=$2; shift 2 ;;
      --vocal-cut) vocal_cut=1; shift ;;
      --no-normalize) normalize=0; shift ;;
      --force) force=1; shift ;;
      --dry-run) dry=1; shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "unknown option: $1 (try --help)" ;;
    esac
  done

  case $kind in
    ringtone)
      duration=${duration:-30}; fade_in=${fade_in:-0.3}; fade_out=${fade_out:-1.5}
      lufs=${lufs:--16}; dest=${out:-$RINGTONES_DIR}
      ;;
    notification)
      duration=${duration:-3}; fade_in=${fade_in:-0.05}; fade_out=${fade_out:-0.4}
      lufs=${lufs:--18}; dest=${out:-$NOTIFICATIONS_DIR}
      ;;
    alarm)
      duration=${duration:-20}; fade_in=${fade_in:-0.2}; fade_out=${fade_out:-0.5}
      lufs=${lufs:--15}; dest=${out:-$RINGTONES_DIR}
      ;;
    *) die "unknown kind: $kind (ringtone, notification or alarm)" ;;
  esac
  [[ $channels == mono || $channels == stereo ]] || die "--channels must be mono or stereo"
  [[ $pick =~ ^[0-9]+$ ]] || die "--pick must be a positive integer"

  if ((loop_safe)); then
    fade_in=0.05
    fade_out=0.05
  fi

  need ffmpeg
  need ffprobe

  local tmp="" src="$source" title=""

  if [[ -z $src ]]; then
    need yt-dlp
    if [[ -z $url ]]; then
      [[ -n $query ]] || die "one of --url, --query or --source is required"
      url=$(yt-dlp --flat-playlist --no-warnings --ignore-errors \
        --print "%(webpage_url)s" "ytsearch${pick}:${query}" | tail -n1)
      [[ -n $url ]] || die "no YouTube result for: $query"
    fi

    tmp=$(mktemp -d "${TMPDIR:-/tmp}/ringtone-forge.XXXXXX")
    WORKDIRS+=("$tmp")
    printf 'source: %s\n' "$url" >&2
    yt-dlp -f "bestaudio/best" --no-playlist --no-warnings \
      -o "$tmp/source.%(ext)s" "$url" >&2
    src=$(find "$tmp" -maxdepth 1 -type f -name 'source.*' ! -name '*.part' | head -n1)
    [[ -n $src && -f $src ]] || die "download produced no audio file"
    title=$(yt-dlp --no-warnings --get-title "$url" 2>/dev/null || true)
  fi

  local src_dur
  src_dur=$(probe_duration "$src")
  [[ $src_dur =~ ^[0-9]+([.][0-9]+)?$ ]] || die "cannot read duration of: $src"

  if awk -v s="$start" -v d="$src_dur" 'BEGIN{exit !(s >= d)}'; then
    die "--start ${start}s is past the end of the source (${src_dur}s)"
  fi
  if awk -v e="$(awk -v s="$start" -v d="$duration" 'BEGIN{print s + d}')" \
      -v d="$src_dur" 'BEGIN{exit !(e > d + 0.05)}'; then
    duration=$(awk -v s="$start" -v d="$src_dur" 'BEGIN{printf "%.3f", d - s}')
    warn "clip ran past the source; shortened to ${duration}s"
  fi
  if awk -v d="$duration" 'BEGIN{exit !(d < 0.5)}'; then
    die "clip would be shorter than 0.5s"
  fi

  fade_in=$(awk -v f="$fade_in" -v d="$duration" 'BEGIN{printf "%.3f", (f > d/3 ? d/4 : f)}')
  fade_out=$(awk -v f="$fade_out" -v d="$duration" 'BEGIN{printf "%.3f", (f > d/3 ? d/4 : f)}')
  local fade_out_at
  fade_out_at=$(awk -v d="$duration" -v f="$fade_out" 'BEGIN{printf "%.3f", d - f}')

  local filters="aresample=48000"
  if ((vocal_cut)); then
    [[ $(ffprobe -v error -show_entries stream=channels -of default=nw=1:nk=1 "$src" | head -n1) == 2 ]] ||
      die "--vocal-cut needs a stereo source"
    filters="pan=stereo|c0=0.5*c0-0.5*c1|c1=0.5*c1-0.5*c0,aresample=48000"
  fi
  [[ -n $highpass ]] && filters+=",highpass=f=${highpass}"
  [[ -n $lowpass ]] && filters+=",lowpass=f=${lowpass}"
  [[ -n $treble ]] && filters+=",treble=g=${treble}:f=8000"
  if ((normalize)); then
    if [[ $kind == notification ]]; then
      local maxv gain
      maxv=$(ffmpeg -nostdin -hide_banner -ss "$start" -t "$duration" -i "$src" \
        -af volumedetect -f null - 2>&1 |
        awk '/max_volume:/ {print $(NF-1); exit}')
      if [[ $maxv =~ ^-?[0-9]+([.][0-9]+)?$ ]]; then
        gain=$(awk -v m="$maxv" -v t="$TARGET_PEAK" 'BEGIN{printf "%.2f", t - m}')
        filters+=",volume=${gain}dB,alimiter=limit=0.708:level=disabled"
      else
        warn "could not measure peak; skipping peak normalization"
      fi
    else
      filters+=",loudnorm=I=${lufs}:TP=-2.0:LRA=11,aresample=48000,alimiter=limit=0.708:level=disabled"
    fi
  fi
  filters+=",afade=t=in:st=0:d=${fade_in}"
  filters+=",afade=t=out:st=${fade_out_at}:d=${fade_out}"

  local ext acodec
  case $format in
    ogg) ext=ogg; acodec=(-c:a libvorbis -q:a 5) ;;
    mp3) ext=mp3; acodec=(-c:a libmp3lame -q:a 2) ;;
    m4a) ext=m4a; acodec=(-c:a aac -b:a 192k) ;;
    *) die "unknown format: $format (ogg, mp3 or m4a)" ;;
  esac

  [[ -n $name ]] || name=${title:-$(basename "${src%.*}")}
  local base
  base=$(slugify "$name")
  [[ -n $base ]] || base=sound
  mkdir -p "$dest"
  local output="$dest/${base}.${ext}"

  if [[ -e $output && $force -eq 0 ]]; then
    die "refusing to overwrite ${output}; pass --force (or pick another --name)"
  fi

  local cmd=(ffmpeg -nostdin -hide_banner -y
    -ss "$start" -t "$duration" -i "$src"
    -af "$filters"
    -ac "$([[ $channels == mono ]] && echo 1 || echo 2)" -ar 48000
    -map_metadata -1
    "${acodec[@]}" "$output")

  if ((dry)); then
    printf '%q ' "${cmd[@]}"; printf '\n'
    printf 'filters: %s\n' "$filters"
    return 0
  fi

  printf 'encoding: %s (%ss from %ss, %s, %s, %s)\n' \
    "$output" "$duration" "$start" "$format" "$channels" "$kind" >&2
  "${cmd[@]}"

  verify_file "$output"
  printf 'ready: %s\n' "$output"
}


cmd_audition() {
  local at="" offsets="" play=0 base="0" name="sample" outdir=""
  local src="" url="" query="" pick=1
  local -a pass=()

  while (($#)); do
    case $1 in
      --at) at=$2; shift 2 ;;
      --offsets) offsets=$2; shift 2 ;;
      --play) play=1; shift ;;
      --source) src=$2; shift 2 ;;
      --url) url=$2; shift 2 ;;
      --query) query=$2; shift 2 ;;
      --pick) pick=$2; shift 2 ;;
      --start) base=$2; pass+=("$1" "$2"); shift 2 ;;
      --name) name=$2; pass+=("$1" "$2"); shift 2 ;;
      --out) outdir=$2; shift 2 ;;
      --duration|--kind|--format|--fade-in|--fade-out|--lufs|--channels|--highpass|--lowpass|--treble)
        pass+=("$1" "$2"); shift 2 ;;
      --force|--no-normalize|--loop-safe|--dry-run) pass+=("$1"); shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "unknown audition option: $1 (try --help)" ;;
    esac
  done

  if [[ -z $src ]]; then
    need yt-dlp
    if [[ -z $url ]]; then
      [[ -n $query ]] || die "audition needs --source, --url or --query"
      url=$(yt-dlp --flat-playlist --no-warnings --ignore-errors \
        --print "%(webpage_url)s" "ytsearch${pick}:${query}" | tail -n1)
      [[ -n $url ]] || die "no YouTube result for: $query"
    fi
    local dl
    dl=$(mktemp -d "${TMPDIR:-/tmp}/ringtone-audition-src.XXXXXX")
    WORKDIRS+=("$dl")
    printf 'source: %s\n' "$url" >&2
    yt-dlp -f "bestaudio/best" --no-playlist --no-warnings \
      -o "$dl/source.%(ext)s" "$url" >&2
    src=$(find "$dl" -maxdepth 1 -type f -name 'source.*' ! -name '*.part' | head -n1)
    [[ -n $src && -f $src ]] || die "download produced no audio file"
  fi
  pass+=("--source" "$src")

  local base_s
  base_s=$(to_seconds "$base")

  local -a starts=()
  local -a parts=()
  if [[ -n $at ]]; then
    IFS=',' read -r -a parts <<< "$at"
    local t
    for t in "${parts[@]}"; do starts+=("$(to_seconds "$t")"); done
  else
    [[ -n $offsets ]] || offsets="0,1.5,3"
    IFS=',' read -r -a parts <<< "$offsets"
    local o
    for o in "${parts[@]}"; do
      starts+=("$(awk -v b="$base_s" -v o="$o" 'BEGIN{printf "%.3f", b + o}')")
    done
  fi
  ((${#starts[@]})) || die "no sample offsets given"

  [[ -n $outdir ]] || outdir="${TMPDIR:-/tmp}/ringtone-auditions/$(slugify "$name")-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$outdir"

  local s label i=0
  for s in "${starts[@]}"; do
    i=$((i + 1))
    label=$(printf '%02d' "$i")
    printf 'sample %s at %ss\n' "$label" "$s" >&2
    cmd_make "${pass[@]}" --start "$s" --name "${name}-${label}" --out "$outdir" --force
  done

  printf '\nsamples in %s:\n' "$outdir"
  local f
  for f in "$outdir"/*; do
    [[ -f $f ]] && printf '  %s\n' "$f"
  done

  if ((play)); then
    for f in "$outdir"/*; do
      [[ -f $f ]] || continue
      printf '\n== %s ==\n' "$(basename "$f")"
      play_file "$f"
    done
  fi
}

cmd_accept() {
  local file=${1:-} kind="notification" name="" force=0
  shift || true
  while (($#)); do
    case $1 in
      --kind) kind=$2; shift 2 ;;
      --name) name=$2; shift 2 ;;
      --force) force=1; shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "unknown accept option: $1 (try --help)" ;;
    esac
  done

  [[ -f $file ]] || die "no such sample: ${file:-<empty>}"
  local dest
  case $kind in
    ringtone|alarm) dest=$RINGTONES_DIR ;;
    notification) dest=$NOTIFICATIONS_DIR ;;
    *) die "unknown kind: $kind (ringtone, notification or alarm)" ;;
  esac

  local ext base out
  ext=${file##*.}
  [[ $ext =~ ^(ogg|mp3|m4a|wav|flac)$ ]] || die "unsupported sample extension: $ext"
  base=$(slugify "${name:-$(basename "${file%.*}")}")
  out="$dest/${base}.${ext}"

  if [[ -e $out && $force -eq 0 ]]; then
    die "refusing to overwrite ${out}; pass --force to replace it"
  fi

  verify_file "$file"
  mkdir -p "$dest"
  mv -f -- "$file" "$out"
  rmdir -- "$(dirname "$file")" 2>/dev/null || true
  printf 'accepted: %s\n' "$out"
}

case ${1:-} in
  search) shift; cmd_search "$@" ;;
  audition) shift; cmd_audition "$@" ;;
  accept) shift; cmd_accept "$@" ;;
  make) shift; cmd_make "$@" ;;
  verify) shift; verify_file "${1:-}" ;;
  preview) shift; cmd_preview "${1:-}" ;;
  -h|--help|help|"") usage ;;
  *) die "unknown command: $1 (try --help)" ;;
esac
