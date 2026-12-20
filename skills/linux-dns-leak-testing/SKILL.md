---
name: linux-dns-leak-testing
description: "Test and fix Linux DNS leaks: WireGuard/OpenVPN, NetworkManager, resolvectl, dig and tcpdump on 53/853. Use when checking VPN DNS privacy."
---

# Linux DNS Leak Testing

## WHEN TO USE

- A VPN or WireGuard tunnel is up and you need to know whether name resolution follows it.
- Browsing feels covered but the ISP can still see which sites are visited.
- After a system update, a new Wi-Fi connection, or an edited VPN profile — any of which can silently restore ISP resolvers.
- `resolvectl status` shows DNS servers on the physical link and you cannot tell which one answers.

## PRE-FLIGHT

### 1. Write down the intent

A leak is measured against an intent, not an absolute:

1. **Which resolver should answer** (tunnel-pushed, self-hosted, or a named DoT resolver)?
2. **Which traffic must never leave unencrypted** — UDP/53 to anything but the tunnel, or all DNS?
3. **Is split DNS intended?** Internal names going to an internal resolver is correct, not a leak.

### 2. Install the tools the procedure needs

None of these ship on a default Ubuntu 24.04 desktop:

```sh
sudo apt install dnsutils tcpdump whois
```

### 3. Capture the known-bad baseline — tunnel **down**, before any fix

A test you never saw fail proves nothing. With the tunnel down, these must return the ISP resolver:

```sh
sudo wg-quick down wg0            # or: sudo systemctl stop wg-quick@wg0
resolvectl flush-caches
dig +short whoami.akamai.net
dig +short TXT o-o.myaddr.l.google.com
```

Record the addresses. With the tunnel **up**, the same probes must return the intended resolver. Re-run this baseline at the start of every audit but only while the fail-closed firewall from step 6f is *not* installed — once it is, tunnel-down means silence, not the ISP.

```sh
ip -brief addr show          # physical NIC (wlan0/eth0) and tunnel (tun0/wg0)
```

## PROCEDURE

### 1. Find out who actually owns name resolution

Before trusting any `resolvectl` output, prove the stub is in the path:

```sh
readlink -f /etc/resolv.conf
cat /etc/resolv.conf
systemctl is-active systemd-resolved
command -v resolvconf || echo "no resolvconf shim"
```

| Result | Meaning |
| :--- | :--- |
| `→ /run/systemd/resolve/stub-resolv.conf` | Stub in the path; `resolvectl` is your evidence tool |
| Plain file naming `10.8.0.1` | `resolvconf`/openresolv overwrote the stub; `resolvectl` now describes nothing that answers |
| `127.0.0.53` in `resolv.conf` | The stub itself — normal, not a leak. What matters is its upstream |

Then read the per-link state:

```sh
resolvectl status | grep -E 'Link |DNS Servers|DNS Domain|Protocols|Default Route'
resolvectl dns
```

- A physical link with `DNS Servers:` while the tunnel is the intended path is a candidate answer for every query — DHCP links default to the `~.` route, so they answer every name.
- `Protocols:` shows `+DNSOverTLS` or `-DNSOverTLS`; the default-route flag is `Default Route setting: yes` on newer systemd and `+DefaultRoute` on the same `Protocols:` line on older ones.
- The cheapest per-query proof is `resolvectl query`'s footer, which names the link and whether the data came from cache, local, or encrypted transport (exact wording varies by systemd version):

```sh
resolvectl query --cache=no example.com
```

### 2. Confirm the resolver is routed into the tunnel

Configuration can lie; the route table cannot. Substitute the resolver address from step 1:

```sh
sudo wg show wg0 allowed-ips
ip route get 10.8.0.1            # the resolver from step 1
ip -6 route get 2606:4700:4700::1111   # your IPv6 resolver
```

If `AllowedIPs` does not cover the resolver, or the profile uses `Table = off` with a custom table, the query leaves unencrypted no matter what resolved reports. No leak test can fix a missing route.

### 3. Ask the internet which resolver it sees

Both probes report the **resolver's** egress address, not your host's:

```sh
dig +short whoami.akamai.net
dig +short TXT o-o.myaddr.l.google.com
whois "$(dig +short whoami.akamai.net | tr -d '"')" | grep -Ei 'netname|descr|org'
```

A cached answer hides a leak, so flush and query a name that has never been seen. Use a random label under a real domain, not `.invalid` — RFC 6761 reserves `.invalid`, and resolvers such as BIND and unbound answer it locally without forwarding, so the query never travels.

```sh
resolvectl flush-caches
dig +short "$(openssl rand -hex 8).example.com"   # NXDOMAIN is the expected answer
```

### 4. Sniff the physical interface — the decisive test

Capture on the physical NIC, not `-i any`: the whole diagnosis depends on which interface a packet appeared on, and `-i any` merges `lo`, the tunnel, and the NIC into one stream.

```sh
sudo timeout 40 tcpdump -i wlan0 -n -e '(udp or tcp) and (port 53 or port 853)'
```

While it runs, in a second terminal:

```sh
dig +short "$(openssl rand -hex 8).example.com"
curl -sI https://example.com >/dev/null
```

Prove the capture itself works: the WireGuard transport is visible on the same NIC as UDP to the peer endpoint port, which is not port 53.

```sh
sudo timeout 10 tcpdump -i wlan0 -n 'udp port 51820'   # your actual Endpoint port
```

Read the result:

| Observation | Meaning |
| :--- | :--- |
| Nothing on 53 or 853 | No plaintext or DoT DNS on the physical NIC |
| `wlan0 … > x.x.x.x.53` | **Leak** — plaintext DNS outside the tunnel |
| `wlan0 … > x.x.x.x.853` | **Leak of query names** — DoT bypassing the tunnel |

The next two rows need a second, separate capture; they cannot appear in a `wlan0` capture:

```sh
sudo timeout 20 tcpdump -i wg0 -n '(port 53)'
```

| Observation | Meaning |
| :--- | :--- |
| `wg0 … > x.x.x.x.53` | Decapsulated inner packet, i.e. the tunnel did carry it |
| `lo` → `127.0.0.53` (capture `-i lo`) | Local stub, expected |

`wg0` shows the inner packet only; the outer encapsulation appears on the physical NIC as UDP to the endpoint, so a `wg0` capture cannot distinguish "delivered" from "dropped by the tunnel".

**Blind spot, state it out loud:** port 443 is invisible here. A browser doing DoH to its own provider leaks every name and this capture still looks clean.

### 5. Check applications that bring their own resolver

- **Firefox:** `network.trr.mode` in `about:config`. `2` = DoH with fallback to the system resolver (still leaks); `3` = DoH only (bypasses the tunnel, leaking names to the DoH provider). `0` hands resolution back to the system.
- **Chrome/Chromium:** Settings → Privacy and security → Use secure DNS. Same trade-off, not a fix.
- **Containers:** Docker's embedded `127.0.0.11` forwards to the host resolvers, so a host leak is a container leak.
- **Statically linked binaries** ignore `nsswitch.conf` and resolved; test the actual client when it matters.
- **LLMNR/mDNS** broadcast hostnames on 5353/137 in the clear; they carry names, not just addresses.

### 6. Fix the leak — in this order

**6a. Decide who owns `/etc/resolv.conf`.** Ubuntu ships no `resolvconf`, so check which of two symptoms you have:

- Stub symlink intact but `command -v resolvconf` empty: `wg-quick` logged `resolvconf: command not found` and discarded your `DNS=` line. The tunnel's resolver never reached resolved, so the ISP resolver from DHCP still answers.
- `/etc/resolv.conf` is a plain file: something else wrote it (`openresolv`, or NetworkManager with `rc-manager=file`). The stub is bypassed, so `resolvectl` describes a world applications do not use.

Install the systemd shim, restore the stub, and restart the tunnel:

```sh
sudo apt install systemd-resolvconf     # conflicts with and replaces openresolv
sudo systemctl enable --now systemd-resolved
sudo ln -sf /run/systemd/resolve/stub-resolv.conf /etc/resolv.conf
sudo wg-quick down wg0 && sudo wg-quick up wg0
readlink -f /etc/resolv.conf            # must end in stub-resolv.conf again
resolvectl status wg0
```

If NetworkManager owns the file, set `dns=systemd-resolved` under `[main]` in `/etc/NetworkManager/NetworkManager.conf` (plus `rc-manager=symlink` to keep the stub link) instead of writing the symlink yourself. If the shim rejects the flags `wg-quick` passes to `resolvconf`, fall back to `openresolv` — then `resolv.conf` is the source of truth and the packet capture, not `resolvectl`, is your evidence.

**6b. Stop the physical link from claiming ISP resolvers.** Use the connection *name* from `nmcli connection show`, not the SSID — they diverge as soon as a second profile exists. Both families, or you have recreated the IPv6 bypass.

```sh
nmcli connection show
nmcli connection modify "<connection-name>" ipv4.ignore-auto-dns yes ipv6.ignore-auto-dns yes
nmcli connection up "<connection-name>"
nmcli -f ipv4.dns,ipv4.ignore-auto-dns,ipv6.ignore-auto-dns connection show "<connection-name>"
```

When NetworkManager owns the tunnel, put the resolver on the tunnel link and make it win:

```sh
nmcli connection modify wg0 ipv4.dns "10.8.0.1" ipv4.ignore-auto-dns yes
nmcli connection modify wg0 ipv4.dns-priority -50 ipv4.dns-search "~."
```

With `wg-quick`, the equivalent lives in `/etc/wireguard/wg0.conf` as `DNS = 10.8.0.1`.

**6c. Encrypt DNS globally — additive, not a replacement.** Global `DNS=` is queried *in parallel with* per-link servers, so it does not suppress a DHCP-supplied resolver; do 6b as well.

```ini
# /etc/systemd/resolved.conf
[Resolve]
DNS=1.1.1.1#cloudflare-dns.com 9.9.9.9#dns.quad9.net
DNSOverTLS=yes
Domains=~.
```

```sh
sudo systemctl restart systemd-resolved
resolvectl status | grep -E 'DNS Servers|Protocols'
```

`DNSOverTLS=yes` is **strict**: no certificate, no lookup — it fails rather than downgrades. `DNSOverTLS=opportunistic` is the downgradeable mode. Pick `yes` for privacy and keep servers known to support DoT.

**6d. Handle IPv6 deliberately.** IPv6 resolvers are the classic bypass when only IPv4 is tunneled:

```sh
ip -6 route show default
sysctl net.ipv6.conf.all.disable_ipv6
```

Either route `::/0` through the tunnel (`AllowedIPs = ::/0`), or disable it in both sysctls — `net.ipv6.conf.all.disable_ipv6=1` **and** `net.ipv6.conf.default.disable_ipv6=1` — then re-init the link for existing interfaces. Not both, and not without re-testing.

**6e. Make OpenVPN update the resolver.** Without a hook the tunnel comes up and `/etc/resolv.conf` stays as it was:

```sh
sudo apt install openvpn-systemd-resolved
# in the client profile:
#   script-security 2
#   up /etc/openvpn/update-systemd-resolved
#   down /etc/openvpn/update-systemd-resolved
#   down-pre
```

**6f. Fail closed at the firewall — last, because it changes failure modes.** Replace `wg0` with your tunnel interface; `tun0` is only correct for OpenVPN.

```sh
sudo nft add table inet dnsleak
sudo nft 'add chain inet dnsleak output { type filter hook output priority -10; policy accept; }'
sudo nft add rule inet dnsleak output oifname "lo" accept
sudo nft add rule inet dnsleak output oifname "wg0" accept
sudo nft add rule inet dnsleak output udp dport { 53, 853 } drop
sudo nft add rule inet dnsleak output tcp dport { 53, 853 } drop
sudo nft list table inet dnsleak
```

With a hostname endpoint, this rule stops the next `wg-quick up` from resolving it — the tunnel that would carry DNS can never return. Pin the address first:

```sh
getent ahostsv4 vpn.example.com | head -1   # then Endpoint = <ip>:51820 in wg0.conf
# or add the name and address to /etc/hosts
```

Persist only after that, and decide deliberately that DNS stops working whenever the tunnel drops:

```sh
sudo install -d /etc/nftables.d
sudo nft list table inet dnsleak | sudo tee /etc/nftables.d/dnsleak.nft
# include "/etc/nftables.d/*.nft" from /etc/nftables.conf, then:
sudo nft -c -f /etc/nftables.conf      # syntax check the persisted file
sudo systemctl enable nftables
```

The dump is a bare `table inet dnsleak { … }` definition, so loading it by hand on a host that already has the table fails with "File exists" — delete the table first, or let boot load it.

## VERIFY

Run the cycle tunnel-**down** first and record it, then tunnel-**up**. Skip the down leg once 6f is installed: silence is the expected result there, and silence also looks like a pass.

```sh
resolvectl status | sed -n '/Link/,+6p'
resolvectl query --cache=no example.com
sudo wg show wg0 allowed-ips
ip route get 10.8.0.1
dig +short whoami.akamai.net
dig +short TXT o-o.myaddr.l.google.com
sudo timeout 40 tcpdump -i wlan0 -n -e '(udp or tcp) and (port 53 or port 853)'
```

Pass condition, all three at once:

1. The resolver seen from outside belongs to the intended resolver, for a fresh name.
2. `ip route get <resolver>` shows `dev <tunnel>`.
3. The physical-NIC capture shows nothing on 53 or 853 while a *fresh* name is resolved.

Re-run after every system update, Wi-Fi change, and VPN profile edit — leaks return on their own.

## GUARDRAILS

- Do not treat `127.0.0.53` as a leak; locate the upstream behind the stub.
- Do not read `resolvectl` when `/etc/resolv.conf` is a plain file; fix the ownership first (6a).
- Do not treat split DNS for internal domains as a leak when it is the intent.
- Do not call a check clean after sniffing only port 53; DoT (853) and DoH (443) are separate channels, and 443 is not visible in this test at all.
- Do not copy the firewall block before substituting your tunnel interface; a `tun0` rule on a `wg0` host drops DNS to your own resolver.
- Do not block port 53 with a hostname VPN endpoint until the endpoint is pinned; you brick the tunnel's recovery.
- Do not disable IPv6 as a reflex; an IPv6-only network loses connectivity, and a tunnel carrying `::/0` needs nothing.
- Do not claim anonymity from a DNS test. It covers name resolution only; traffic, TLS SNI, and destination addresses are separate.
- Do not upload captures or query logs to public leak-test sites without noting they see every name you resolve; a capture file is sensitive evidence.
- Do not draw conclusions from a single cached `dig`; re-query a fresh name after flushing the cache.

## SOURCES

- <https://linuxsecurity.com/features/linux-network-dns-leak-testing>
- <https://www.freedesktop.org/software/systemd/man/latest/resolved.conf.html>
- <https://www.freedesktop.org/software/systemd/man/latest/systemd-resolved.service.html>
- <https://www.freedesktop.org/software/systemd/man/latest/resolvectl.html>
- <https://wiki.archlinux.org/title/Systemd-resolved>
- <https://networkmanager.dev/docs/api/latest/settings-ipv4.html>
