---
name: nixos-hardening
description: "Harden NixOS declaratively: LUKS and impermanence, replacing sudo and setuid binaries with run0, hardened kernel, sysctl and boot parameters, systemd service sandboxing, SSH, USBGuard, auditd, NTS time, and encrypted secrets. Use when reviewing or tightening the security posture of a NixOS configuration."
---

# NixOS Hardening

## WHEN TO USE

- Reviewing or tightening a NixOS configuration's attack surface.
- Removing `sudo`/setuid wrappers, splitting admin from daily use, or adopting `run0`.
- Tuning the kernel, sysctl, boot parameters, and module blacklist.
- Hardening systemd services, OpenSSH, USB ports, logging, or auditing.
- Setting up impermanence, encrypted secrets, or NTS time synchronization.

## PRE-FLIGHT (do not skip)

1. Edit the git base (`~/Projects/papanito/nixos-configuration`), not `/etc/nixos`; privileged
   applies (`nixreb`, `nixos-rebuild switch`) are the user's (interactive `run0`/polkit).
2. Prove evaluation and build without root first: `nixos-rebuild build --flake .#<host>`.
3. One feature per commit. Keep a known-good generation and use `specialisation.<name>.configuration`
   for anything that can lock you out (USBGuard, kernel, module blacklist, display manager).
4. Expect breakage: hardening trades compatibility and performance for isolation; record what
   each change breaks. Ignore Flatpak and Snap (see `nixos-expert-protocol`).
5. Branch choice: `nixos-unstable` gets security patches faster but regresses more often; stable
   backports critical fixes slowly. A hybrid pins security-sensitive packages from unstable, and
   nixpkgs cooldowns delay new upstream revisions by ~7 days.

## PROCEDURE

### 1. Install, encryption, and desktop

- Start from the minimal ISO, use full-disk encryption (LUKS; disko for encrypted BTRFS subvols),
  and plan for post-quantum rotation (NIST ML-KEM standards).
- Refuse proprietary packages unless required:

  ```nix
  nixpkgs.config.allowUnfree = false;
  # flake:
  pkgs = import nixpkgs {
    system = "x86_64-linux";
    config = { allowUnfree = false; };
  };
  ```

- Before adding software, check the package homepage's maintenance and known CVEs, and confirm the
  nixpkgs `package.nix` carries the patched version.
- Prefer GNOME, KDE Plasma, Sway, or Hyprland and secure screencopy. Disable Xwayland and
  `xdg-desktop-portal-wlr` when unused:

  ```nix
  wayland.windowManager.sway.extraConfig = ''
    xwayland disable
  '';
  systemd.user.services."xdg-desktop-portal-wlr".enable = false;
  xdg.portal.wlr.enable = false;
  ```

- Optional: impermanence with a `tmpfs` root wipes mutable state each boot; it is destructive and
  must match an encrypted install exactly.

### 2. Users, setuid, and run0

```nix
{ config, pkgs, lib }:
{
  users.users.admin = {
    isNormalUser = true;
    extraGroups = [ "wheel" ];
    initialHashedPassword = "changeme"; # mkpasswd --method=yescrypt, or passwd admin
  };
  users.users.daily = {
    isNormalUser = true;
    extraGroups = lib.mkForce [ "networkmanager" "audio" "video" ];
    initialHashedPassword = "changeme";
  };
  users.groups.admin = {}; users.groups.daily = {};
  users.mutableUsers = false;

  security = {
    run0.enableSudoAlias = true; # alias sudo = run0
    polkit.enable = true;
    sudo.enable = false;
    wrappers = {
      su.enable = lib.mkForce false;
      sudoedit.enable = lib.mkForce false;
      sg.enable = lib.mkForce false;
      fusermount.enable = lib.mkForce false;
      fusermount3.enable = lib.mkForce false;
      pkexec.setuid = lib.mkForce false;
      newgrp.setuid = lib.mkForce false;
      newuidmap.setuid = lib.mkForce false;
      newgidmap.setuid = lib.mkForce false;
      # mount.enable = lib.mkForce false; # keep if fileSystems options rely on it
    };
    pam.services.swaylock = {
      text = ''
        auth include login
        account include login
        password include login
        session include login
      '';
    };
    # run0 does not cache credentials; nixos-rebuild triggers 3 polkit prompts.
    polkit.extraConfig = ''
      polkit.addRule(function(action, subject) {
        if (subject.user == "user-name") {
          if (action.id.indexOf("org.nixos") == 0) {
            polkit.log("Caching admin authentication for single NixOS operation");
            return polkit.Result.AUTH_ADMIN_KEEP;
          }
        }
      });
    '';
  };

  # Convenience rebuild wrapper, e.g. in zsh.nix
  programs.zsh.initContent = ''
    fr() {
      run0 nixos-rebuild switch --flake "/home/$USER/flake#"$(hostname)
    }
  '';
}
```

- Add PAM entries for `hyprlock` too (same `login` includes as `swaylock`).
- Never disable `unix_chkpwd`: it is the PAM helper that reads `/etc/shadow`.
- Disable only wrappers you do not use; `umount`, `mtr-packet`, `fusermount*`, `newuidmap`/`newgidmap`
  are candidates. `mount` is needed for mount options such as boot `fmask`/`dmask`.
- With `users.mutableUsers = false`, imperative `adduser`/`usermod` changes are lost on rebuild.
- List remaining SUID binaries after a rebuild:

  ```sh
  sudo find / -perm -4000 -type f -ls 2>/dev/null
  ls -la /run/wrappers/bin/; find /run/wrappers -perm -4000 -ls
  ```

- For limited privilege grants prefer Linux capabilities over new setuid helpers.

### 3. Kernel, sysctl, and boot parameters

- Import the hardened profile after reading `hardened.nix` first (a removal proposal exists):

  ```nix
  { pkgs, inputs, ... }: let
    modulesPath = "${inputs.nixpkgs}/nixos/modules";
  in {
    imports = [ "${modulesPath}/profiles/hardened.nix" ];
  }
  ```

- Or select the hardened kernel: `boot.kernelPackages = pkgs.linuxPackages_hardened;`.
  `linuxPackages_hardened` disables unprivileged user namespaces (breaks Flatpak, Chromium
  sandboxes, some containers) and does not support `.extend`.
- Inspect the active kernel and its config:

  ```sh
  uname -a; zcat /proc/config.gz | grep -E 'CONFIG_HARDENED_USERCOPY|CONFIG_STACKPROTECTOR'
  ```

- Kernel module toggles:

  ```nix
  security = {
    protectKernelImage = true;
    lockKernelModules = false; # true breaks iptables, wireguard, virtd
    forcePageTableIsolation = true;
    allowUserNamespaces = true;
    unprivilegedUsernsClone = config.virtualisation.containers.enable;
    allowSimultaneousMultithreading = true; # false for SMT attack containment
  };
  ```

- Aggressive `boot.kernel.sysctl` baseline:

  ```nix
  boot.kernel.sysctl = {
    "fs.suid_dumpable" = 0; "fs.protected_symlinks" = 1; "fs.protected_hardlinks" = 1;
    "fs.protected_fifos" = 2; "fs.protected_regular" = 2;
    "kernel.kptr_restrict" = 2; "kernel.dmesg_restrict" = 1;
    "kernel.unprivileged_bpf_disabled" = 1; "kernel.perf_event_paranoid" = 3;
    "kernel.kexec_load_disabled" = 1; "kernel.sysrq" = 4;
    "kernel.unprivileged_userns_clone" = 1; # 0 if no containers/flatpak/NH
    "kernel.yama.ptrace_scope" = 2; "dev.tty.ldisc_autoload" = 0;
    "vm.unprivileged_userfaultfd" = 0; "vm.mmap_rnd_bits" = 32;
    "vm.mmap_rnd_compat_bits" = 16; "kernel.randomize_va_space" = 2;
    "net.ipv4.tcp_syncookies" = 1; "net.ipv4.tcp_rfc1337" = 1;
    "net.ipv4.conf.default.rp_filter" = 1; "net.ipv4.conf.all.rp_filter" = 1;
    "net.ipv4.conf.all.accept_redirects" = 0; "net.ipv4.conf.default.accept_redirects" = 0;
    "net.ipv4.conf.all.secure_redirects" = 0; "net.ipv4.conf.default.secure_redirects" = 0;
    "net.ipv6.conf.all.accept_redirects" = 0; "net.ipv6.conf.default.accept_redirects" = 0;
    "net.ipv4.conf.all.send_redirects" = 0; "net.ipv4.conf.default.send_redirects" = 0;
    "net.ipv4.icmp_echo_ignore_all" = 1;
    "net.ipv4.conf.all.forwarding" = 0; "net.ipv6.conf.all.forwarding" = 0;
    "net.ipv4.conf.all.accept_source_route" = 0; "net.ipv4.conf.default.accept_source_route" = 0;
    "net.ipv6.conf.all.accept_source_route" = 0; "net.ipv6.conf.default.accept_source_route" = 0;
    "net.ipv6.conf.all.accept_ra" = 0; "net.ipv6.conf.default.accept_ra" = 0;
    "net.ipv4.icmp_ignore_bogus_error_responses" = 1;
  };
  ```

- Audit with `kernel-hardening-checker` and diff before/after a change:

  ```sh
  environment.systemPackages = [ pkgs.kernel-hardening-checker ]; # in config
  sudo sysctl -a > before.txt   # before rebuild
  sudo sysctl -a > after.txt    # after reboot
  diff before.txt after.txt
  kernel-hardening-checker -l /proc/cmdline -c /proc/config.gz -s after.txt
  cat /sys/kernel/security/lsm
  ```

- Hardened boot parameters:

  ```nix
  boot.kernelParams = [
    "slab_nomerge" "init_on_alloc=1" "init_on_free=1" "page_alloc.shuffle=1"
    "pti=on" "randomize_kstack_offset=on" "vsyscall=none" "debugfs=off"
    "oops=panic" # "module.sig_enforce=1" # breaks VirtualBox / NVIDIA
    "lockdown=confidentiality"
  ];
  ```

- Blacklist unused protocols and filesystems, and disable firewire/thunderbolt when unused:

  ```nix
  boot.blacklistedKernelModules = [
    "dccp" "sctp" "rds" "tipc" "n-hdlc" "ax25" "netrom" "x25" "rose"
    "decnet" "econet" "af_802154" "ipx" "appletalk" "psnap" "p8023" "p8022"
    "can" "atm" "cramfs" "freevxfs" "jffs2" "hfs" "hfsplus" "udf" "vivid"
    # "squashfs" "cifs" "nfs" "nfsv3" "nfsv4" "ksmbd" "gfs2"
  ];
  boot.extraModprobeConfig = ''
    install firewire-core /bin/false
    install firewire_core /bin/false
    install firewire-ohci /bin/false
    install firewire_ohci /bin/false
    install firewire_sbp2 /bin/false
    install firewire-sbp2 /bin/false
    install firewire-net /bin/false
    install thunderbolt /bin/false
    install ohci1394 /bin/false
    install sbp2 /bin/false
    install dv1394 /bin/false
    install raw1394 /bin/false
    install video1394 /bin/false
  '';
  ```

### 4. systemd and services

- Harden units by setting `systemd.services.<name>.serviceConfig`:

  ```nix
  systemd.services.bluetooth.serviceConfig = {
    ProtectKernelTunables = lib.mkDefault true;
    ProtectKernelModules = lib.mkDefault true;
    ProtectKernelLogs = lib.mkDefault true;
    ProtectHostname = true; ProtectControlGroups = true;
    ProtectProc = "invisible"; SystemCallArchitectures = "native";
    SystemCallFilter = [ "~@obsolete" "~@cpu-emulation" "~@swap" "~@reboot" "~@mount" ];
  };
  ```

- Score units with `systemd-analyze security` and `systemd-analyze security <unit>`.
- Do **not** set `systemd.coredump.enable = false`: the kernel falls back to `core_pattern=core`
  and drops uncapped `core.<pid>` files in the crashing process's working directory. Keep
  coredump enabled with external storage and size caps, and inspect with `coredumpctl list` /
  `coredumpctl info <pid>`.
- Logging and default services:

  ```nix
  users.groups.netdev = {};
  services = {
    dbus.implementation = "broker"; logrotate.enable = true;
    journald = {
      storage = "volatile"; upload.enable = false; # volatile: logs lost on reboot
      extraConfig = ''
        SystemMaxUse=500M
        SystemMaxFileSize=50M
      '';
    };
  };
  ```

- Disable services you do not use:

  ```nix
  services = {
    avahi.enable = false; geoclue2.enable = false; # mDNS, location
    udisks2.enable = false; accounts-daemon.enable = false;
  };
  networking.modemmanager.enable = false; # WWAN/3G/4G only
  hardware.bluetooth.enable = false; system.autoUpgrade.enable = false;
  ```

### 5. OpenSSH

```nix
{ config, ... }: {
  config.services.fail2ban = {
    enable = true; maxretry = 5; bantime = "1h";
    bantime-increment = {
      enable = true; multipliers = "1 2 4 8 16 32 64 128 256";
      maxtime = "168h"; overalljails = true;
    };
  };
  config.services.openssh = {
      enable = true;
      settings = {
        PasswordAuthentication = false;
        PermitEmptyPasswords = false;
        PermitTunnel = false;
        UseDns = false;
        KbdInteractiveAuthentication = false;
        X11Forwarding = config.services.xserver.enable;
        MaxAuthTries = 3;
        MaxSessions = 2;
        ClientAliveInterval = 300;
        ClientAliveCountMax = 0;
        AllowUsers = [ "your-user" ];
        TCPKeepAlive = false;
        AllowTcpForwarding = false;
        AllowAgentForwarding = false;
        LogLevel = "VERBOSE";
        PermitRootLogin = "no";
        KexAlgorithms = [
          "mlkem768x25519-sha256" "sntrup761x25519-sha512"
          "curve25519-sha256@libssh.org" "ecdh-sha2-nistp521"
          "ecdh-sha2-nistp384" "ecdh-sha2-nistp256"
          "diffie-hellman-group-exchange-sha256"
        ];
        Ciphers = [
          "aes256-gcm@openssh.com" "aes128-gcm@openssh.com"
          "chacha20-poly1305@openssh.com"
          "aes256-ctr" "aes192-ctr" "aes128-ctr"
        ];
        Macs = [
          "hmac-sha2-512-etm@openssh.com" "hmac-sha2-256-etm@openssh.com"
          "umac-128-etm@openssh.com" "hmac-sha2-512"
          "hmac-sha2-256" "umac-128@openssh.com"
        ];
      };
      hostKeys = [
        { path = "/etc/ssh/ssh_host_ed25519_key"; type = "ed25519"; }
      ];
  };
}
```

- Do not enable SSH if unused. Choose either `ssh-agent` or `gpg-agent`, not both. Generate keys
  with `ssh-keygen -t ed25519 -a 32 -f ~/.ssh/id_ed25519_github_$(date +%Y-%m-%d) -C "SSH Key for GitHub"`.
- Verify after switching: `sshd -T`, `systemctl status sshd`, `fail2ban-client status sshd`.

### 6. Auditing, integrity, and malware scans

```nix
# modules/security/auditd-minimal.nix
{
  boot.kernelParams = [ "audit=1" ];
  security.auditd.enable = true; security.audit.enable = true;
  security.audit.rules = [ "-a exit,always -F arch=b64 -S execve" ];
}
```

```nix
{pkgs, ...}: {
  environment.systemPackages = [ pkgs.lynis pkgs.clamav pkgs.aide ];
  services.cron = {
    enable = true;
    systemCronJobs = [
      "0 2 * * * root ${pkgs.clamav}/bin/clamscan -r /home >> /var/log/clamscan.log"
      "0 11 * * * ${pkgs.aide}/bin/aide --check --config /var/lib/aide/aide.conf"
    ];
  };
}
```

- Use either the `clamav` cron job or the `clamd` module, not both. `clamdscan` runs as a different
  user; use `clamdscan --fdpass <path>` to pass file access.
- Create `/var/log/clamscan.log` before scheduling `clamscan`.
- Run `sudo lynis audit system`; the hardening index is an indicator (>75 = above average), not a
  guarantee. Score services with `systemd-analyze security`.

### 7. USB port protection (USBGuard)

```nix
# usbguard.nix
{ config, pkgs, lib, ... }: let
  inherit (lib) mkIf;
  cfg = config.custom.security.usbguard;
in {
  options.custom.security.usbguard.enable = lib.mkEnableOption "usbguard";
  config = mkIf cfg.enable {
    services.usbguard = {
      enable = true;
      IPCAllowedUsers = [ "root" "your-user" ];
      presentDevicePolicy = "allow"; # existing devices pass; new ones must match rules
      rules = ''
        allow with-interface equals { 08:*:* }   # mass storage only
        # allow with-interface equals { 03:*:* } # keyboards/mice — enable before new ones
        reject with-interface all-of { 08:*:* 03:00:* }
        reject with-interface all-of { 08:*:* 03:01:* }
        reject with-interface all-of { 08:*:* e0:*:* }
        reject with-interface all-of { 08:*:* 02:*:* }
      '';
    };
    environment.systemPackages = [ pkgs.usbguard ];
  };
}
```

- Import in `configuration.nix` and set `custom.security.usbguard.enable = true;`.
- The example denies newly attached keyboards and mice (class `03:*:*`) unless allowed. Keep a
  bootable escape hatch:

  ```nix
  specialisation.no-usbguard.configuration.services.usbguard.enable = lib.mkForce false;
  ```

- Inspect devices with `lsusb` and `usbguard list-devices`.

### 8. Secrets, time, boot trust

- Never commit plaintext secrets; use `sops-nix` or `agenix`.
- Replace `timesyncd` with NTS-capable chrony:

  ```nix
  { config, ... }: {
    services.chrony = {
      enable = true; enableNTS = true;
      servers = [
        "server time.cloudflare.com iburst nts"
        "server ntppool1.time.nl iburst nts"
        "server nts.netnod.se iburst nts"
        "server ptbtime1.ptb.de iburst nts"
        "server time.dfm.dk iburst nts" "server time.cifelli.xyz iburst nts"
      ];
    };
  }
  ```

  Verify authentication with `sudo chronyc -N authdata`.
- Secure Boot: set a UEFI administrator password and use Lanzaboote to sign the kernel and
  bootloader.

### 9. Sandboxing and MAC

- AppArmor and SELinux support on NixOS is experimental; do not rely on them for isolation.
- Flatpak/Snap are excluded in this setup. Prefer Nix-native sandboxing; Firejail is a setuid
  program and adds a privilege-escalation surface — bubblewrap has a smaller footprint.
- If Firejail is used anyway, wrap applications explicitly:

  ```nix
  { pkgs, lib, ... }: {
    programs.firejail = {
      enable = true;
      wrappedBinaries = {
        librewolf = {
          executable = "${lib.getBin pkgs.librewolf}/bin/librewolf";
          profile = "${pkgs.firejail}/etc/firejail/librewolf.profile";
        };
      };
    };
  }
  ```

- Flatpak requires unprivileged user namespaces, which the hardened kernel disables.

## VERIFY

- `nixos-rebuild build --flake .#<host>` succeeds before asking for a switch.
- `find / -perm -4000 -type f -ls 2>/dev/null` shows only the wrappers you intentionally kept.
- `systemd-analyze security` reports low exposure for hardened units.
- `sudo sysctl -a` matches the intended values; `kernel-hardening-checker` agrees.
- Lockscreen authentication still works; a fresh SSH login works with the allowed user only.
- USBGuard still admits your keyboard/mouse on reboot (test before relying on it).

## GUARDRAILS

- Never disable coredumps outright; use external storage plus caps instead.
- Never disable `unix_chkpwd`; keep PAM entries for swaylock/hyprlock or you lose your lockscreen.
- Never copy hardening snippets without checking what they break; read comments and test with a
  specialisation or previous generation.
- Do not set `lockKernelModules = true` while using iptables, wireguard, or virtualisation.
- Do not enable SSH unless required; if enabled, do not allow passwords or root login.
- Keep privileged applies with the user; agents prepare config in the git base and verify by
  building, not by switching.
- Document every change with a small, descriptive commit so a breaking change is easy to revert.

## SOURCES

- <https://saylesss88.github.io/nix/hardening_NixOS.html>
- <https://madaidans-insecurities.github.io/guides/linux-hardening.html>
- <https://kspp.github.io/Recommended_Settings>
- <https://github.com/cynicsketch/nix-mineral>
- <https://github.com/wallago/nix-system-services-hardened>
- <https://saylesss88.github.io/installation/enc/lanzaboote.html>
