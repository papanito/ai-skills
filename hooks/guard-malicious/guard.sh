#!/bin/sh
# Example guard: refuse shell commands that destroy a machine or pipe downloaded
# code into a shell. Runs on the file harnesses (exit 2 blocks) and behind a
# generated wrapper on OpenCode (a protocol answer blocks).
#
# The rules are deliberately narrow. They match the catastrophe, not every
# `rm -rf`: deleting a build directory is normal work.
input=$(cat)

block() {
  reason=$1
  case "$input" in
    *'"protocol"'*)
      printf '{"protocol":1,"decision":"block","reason":"%s"}\n' "$reason"
      exit 0
      ;;
  esac
  printf 'guard-malicious: %s\n' "$reason" >&2
  exit 2
}

has() {
  printf '%s' "$input" | grep -Eqi "$1"
}

# rm with -r and -f aimed at /, /*, ~ or $HOME (not at /home/me/project).
has 'rm[[:space:]]+(-[[:alnum:]]+[[:space:]]+)+(/("|[[:space:]]|$|[*])|\*)' &&
  block 'refusing to delete the root directory'
has 'rm[[:space:]]+(-[[:alnum:]]+[[:space:]]+)+(~("|[[:space:]]|$)|"?\$HOME)' &&
  block 'refusing to delete the home directory'
has 'no-preserve-root' &&
  block 'refusing --no-preserve-root'

# rm -rf of a system directory.
has 'rm[[:space:]]+(-[[:alnum:]]+[[:space:]]+)+(/dev/|/etc("|/|$|[[:space:]])|/boot("|/|$|[[:space:]])|/usr("|/|$|[[:space:]])|/lib("|/|$|[[:space:]])|/bin("|/|$|[[:space:]])|/sbin("|/|$|[[:space:]]))' &&
  block 'refusing to delete a system directory'

# Fork bomb.
has ':\(\)[[:space:]]*\{' &&
  block 'refusing a fork bomb'

# Writing over a disk device.
has 'dd[^"]*of=/dev/(sd|hd|vd|nvme|mmcblk|disk)' &&
  block 'refusing to write to a disk device'
has 'mkfs(\.[[:alnum:]]+)?[[:space:]][^"]*/dev/' &&
  block 'refusing to format a device'
has '>[[:space:]]*/dev/(sd|hd|vd|nvme|mmcblk)' &&
  block 'refusing to overwrite a disk device'

# Making the whole filesystem world-writable.
has 'chmod[[:space:]]+(-[[:alnum:]]+[[:space:]]+)*777[[:space:]]+/("|[[:space:]]|$)' &&
  block 'refusing to chmod / 777'

# Downloaded code piped straight into a shell.
has '(curl|wget)[^|"]*\|[[:space:]]*(sudo[[:space:]]+)?(sh|bash|zsh|dash|python[0-9.]*)' &&
  block 'refusing to pipe downloaded code into a shell'

case "$input" in
  *'"protocol"'*) printf '{"protocol":1,"decision":"allow"}\n' ;;
esac
exit 0
