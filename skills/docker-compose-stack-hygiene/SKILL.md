---
name: docker-compose-stack-hygiene
description: "Tidy Docker Compose v2 stacks with anchors, healthcheck depends_on, profiles, include, watch, !reset/!override, inline configs. Use when compose files duplicate or start out of order."
---

# Docker Compose Stack Hygiene

Seven Compose v2 features that remove duplication and startup fragility without plugins. Everything below is part of the Compose Specification; the value is knowing the version gates and the merge semantics.

## WHEN TO USE

- The same `restart:`, `logging:`, or `environment:` block is repeated across services.
- Containers crash on boot with `connection refused` and the workaround is `sleep 30`.
- Admin tools (Adminer, Mailhog, a debug sidecar) ship with every `up`.
- `compose.yaml` is hundreds of lines and edits collide.
- Dev changes require a full `build` for every save.
- A `compose.prod.yaml` override adds a port but cannot remove the base one.
- A small nginx/app config needs its own file that you keep forgetting to mount.

## PRE-FLIGHT

1. Confirm the plugin, not the legacy binary. `docker-compose` (hyphen) is v1 and lacks most of this.

   ```sh
   docker compose version        # need v2.24.4+ for !reset/!override
   docker compose config -q      # validates without printing secrets
   ```

2. Identify which files compose the project model — shell `-f` flags, `COMPOSE_FILE`, and any `include:` entries. Overrides are merged, not replaced; know the full list before editing.
3. Check for an existing `.env`. `${VAR}` interpolation reads it automatically; `env_file:` is a *different* mechanism that sets container env only.
4. Never run `docker compose config` bare in shared terminals or CI logs — it resolves and prints secrets. Use `-q` to validate, `--no-interpolate` to inspect structure, or `--environment` when you really need the interpolation inputs.

## PROCEDURE

### 1. Deduplicate with anchors and `x-` fields

Top-level `x-*` keys are ignored by Compose, which makes them a legal home for shared fragments. `&name` declares the anchor, `*name` aliases it, and `<<:` merges the mapping.

```yaml
x-common: &common
  restart: unless-stopped
  logging:
    driver: json-file
    options:
      max-size: "10m"
      max-file: "3"

services:
  web:
    <<: *common
    build: .
    ports: ["8080:8000"]
  worker:
    <<: *common
    build: .
    command: python worker.py
```

Rules that bite:

- The merge key is shallow. A service that sets `logging:` replaces the whole anchored `logging:` block; it does not deep-merge `driver` and `options`.
- Merge happens once at parse time; changing the anchor later still works, but you cannot override a single nested key from the service.
- Anchors cannot reference a fragment defined *after* it, and they cannot span files.
- Lists are replaced, not appended, by `<<:`.
- Verify with `docker compose config` and look for the resolved values under each service.

### 2. Gate startup on readiness, not on container start

Plain `depends_on` only orders creation. Use the long form with a healthcheck when the process inside the container is not instantly ready.

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 3s
      retries: 10
      start_period: 10s
  web:
    <<: *common
    build: .
    depends_on:
      db:
        condition: service_healthy
        restart: true
```

Then start and wait:

```sh
docker compose up -d --wait            # blocks until running or healthy
docker compose up -d --wait --wait-timeout 120
```

- `start_period` failures are not counted; use it for slow first boots, not as a substitute for `retries`.
- `condition: service_completed_successfully` is the right gate for migrations and one-shot init containers.
- `restart: true` makes Compose restart the dependent service when you explicitly restart the dependency (`docker compose restart db`).
- Healthchecks run inside the container. `curl` must exist there, or use the tool's own check (`pg_isready`, `redis-cli ping`, `wget -qO-`).
- `depends_on` is not a supervisor. A dependency that dies later is not restarted by Compose; use restart policies.

### 3. Keep optional services out of the default stack with profiles

```yaml
services:
  adminer:
    image: adminer
    ports: ["8081:8080"]
    profiles: ["debug"]
```

```sh
docker compose up -d                      # adminer stays stopped
docker compose --profile debug up -d      # adminer joins
COMPOSE_PROFILES=debug docker compose up -d
```

- Services *without* a `profiles:` key always start. Do not add a profile to the core app and expect a plain `up` to launch it.
- Naming a service explicitly (`docker compose up -d adminer`) starts it even when its profile is inactive.
- Profiles do not create ordering or dependency groups; combine with `depends_on` if the tool needs the db.
- Keep `COMPOSE_PROFILES` out of the checked-in `.env` unless the whole team wants that profile on by default.

### 4. Split the file with `include` (not `extends`)

```yaml
# compose.yaml
include:
  - db/compose.yaml
  # long form for per-include overrides:
  # - path: db/compose.yaml
  #   env_file: db/db.env
  #   project_directory: db
```

```yaml
# db/compose.yaml
services:
  db:
    image: postgres:17
    env_file: db.env
    volumes: ["./data:/var/lib/postgresql/data"]
```

- Relative paths inside an included file resolve against **that file's directory** (`db/db.env`, `db/data`), not the root project.
- Included services join the same project and network namespace, so `depends_on: db` keeps working across files.
- A duplicate service name across includes is an error, not a silent winner — fix the name, do not rely on load order.
- `include` ≠ `extends`. `extends` inherits one service definition; `include` composes whole files/projects.
- Validate the assembled model: `docker compose config -q`, then `docker compose config --services` to confirm the expected set.

### 5. Sync code into containers with Compose Watch

```yaml
services:
  web:
    develop:
      watch:
        - action: sync
          path: ./app
          target: /app
          ignore: ["__pycache__/", "*.pyc"]
        - action: rebuild
          path: requirements.txt
```

```sh
docker compose watch              # or: docker compose up --watch
```

- `sync` copies files into the running container; `rebuild` rebuilds the image (and recreates) on change.
- `sync+restart` syncs then restarts the process — the usual choice for Python/Node servers without a reloader.
- `sync+exec` runs a command in the container after syncing (e.g. a reload signal).
- `ignore` takes glob patterns relative to `path`; without it you will sync `.git`, `node_modules`, and caches.
- Watch is a dev-time tool. Do not leave `develop:` in a production image/compose file; keep it in `compose.override.yaml` or an explicit dev file.

### 6. Replace or clear inherited values with `!reset` and `!override`

Normal file layering merges sequences, so adding a port appends it; you cannot remove one by omission.

```yaml
# compose.prod.yaml  (requires Compose v2.24.4+)
services:
  web:
    ports: !override
      - "127.0.0.1:8080:8000"
  adminer:
    ports: !reset []
```

```sh
docker compose -f compose.yaml -f compose.prod.yaml config -q
docker compose -f compose.yaml -f compose.prod.yaml config --no-interpolate | grep -A3 'published'
```

- `!override` replaces the inherited value entirely.
- `!reset` drops the key and restores its zero value; the value after the tag is usually the zero value for that type (`[]`, `{}`, `null`).
- These are YAML tags understood only by Compose. Generic YAML linters/parsers may reject or mangle them; do not "fix" a file by removing the tag.
- On older Compose the behavior silently reverts to merge — check the version before debugging a phantom port.
- Prefer one override file with a clear purpose over a chain of five; merged semantics compose badly.

### 7. Inline small config files with `configs.content`

```yaml
configs:
  nginx_conf:
    content: |
      server {
        listen 80;
        location / {
          proxy_pass http://web:8000;
          proxy_set_header Host $$host;
        }
      }

services:
  proxy:
    image: nginx:stable
    ports: ["80:80"]
    configs:
      - source: nginx_conf
        target: /etc/nginx/conf.d/default.conf
```

- `content` is stored in the Compose file and materialized for the container; no extra file to mount or forget.
- Compose interpolates inside `content`. Escape literal dollars as `$$` (`$$host`, `$$remote_addr`), or Compose substitutes an empty string and emits a warning.
- For real secrets, use a `secrets:` entry or a file-backed config, not `content` — the value ends up in the project model and in `docker compose config`.
- Update the content and `docker compose up -d` recreates the container; a live `restart` alone does not pick up new content.

## VERIFY

```sh
docker compose config -q                              # syntax + model valid, no secret dump
docker compose config --services                      # expected service set across includes
docker compose config --profiles                      # declared profiles
docker compose config | grep -A5 'healthcheck\|depends_on'
docker compose up -d --wait && docker compose ps      # all running/healthy
docker compose --profile debug up -d && docker compose ps
docker compose -f compose.yaml -f compose.prod.yaml config --no-interpolate
docker compose watch                                  # Ctrl-C stops watching, containers keep running
```

## TROUBLESHOOTING

| Symptom | Likely cause | Check |
| --- | --- | --- |
| App still hits `connection refused` with `depends_on` | Short syntax only ordered start | Add `condition: service_healthy` and a real healthcheck |
| Healthcheck never goes healthy | Tool missing in image, or `start_period` too short | `docker inspect --format '{{json .State.Health}}' <ctr>` |
| `--wait` hangs then fails | A dependency never reports healthy | `docker compose ps`, then the service logs |
| `adminer` starts even without `--profile` | It has no `profiles:` key, or `COMPOSE_PROFILES` is set | `docker compose config --profiles` |
| Included service cannot find its env/volume | Paths resolve relative to the included file | Use `./x` relative to `db/`, not the root |
| Duplicate service error after `include` | Same service name in two files | Rename in the included file |
| "Removed" port still published | `!reset`/`!override` ignored on old Compose, or the flag order lost | `docker compose version`; confirm the later file is last in `-f` order |
| nginx gets `Host: ` empty | `$host` interpolated by Compose | Write `$$host` |
| Watch syncs huge trees | Missing `ignore:` globs | Add `.git`, `node_modules`, caches |
| `config` prints the DB password | Interpolation resolves env vars | Validate with `-q`; never paste full output into tickets |

## GUARDRAILS

- Do not commit `.env`, `db/db.env`, or other credential files. `chmod 600 .env db/db.env` and add them to `.gitignore`.
- Do not paste `docker compose config` output into issues — resolved secrets are in plain text. Use `config -q`.
- Do not keep dev-only `develop.watch` or debug-profile services reachable in production; override them out explicitly.
- Do not use `!reset`/`!override` on Compose older than v2.24.4 and assume they took effect — verify the rendered model.
- Do not treat `depends_on` as process supervision or use it to order services on *different* hosts/projects; it is within one project model only.
- Do not put secrets in `configs.content`; use file-backed configs or `secrets`.
- Do not leave `restart: unless-stopped` in an anchored block that also gets merged into one-shot migration jobs — they must exit, not restart.

## VERSION NOTES

| Feature | Minimum Compose |
| --- | --- |
| `depends_on` long syntax (`condition`, `restart`) | 2.x |
| `profiles` | 1.28 / early v2 |
| `include` | 2.20 |
| `develop.watch` | 2.17 (expanded 2.22+) |
| `!reset` / `!override` | **2.24.4** |
| `config --no-interpolate` | 2.24+ |
| `config -q` | 2.x |

## SOURCES

- <https://www.tecmint.com/docker-compose-tricks-linux/>
- <https://docs.docker.com/compose/multiple-compose-files/merge/>
- <https://docs.docker.com/compose/how-tos/project-index/> (`include`)
- <https://docs.docker.com/compose/how-tos/startup-order/>
- <https://docs.docker.com/compose/how-tos/profiles/>
- <https://docs.docker.com/compose/how-tos/use-develop-watch/>
- <https://docs.docker.com/reference/compose-file/merge/>
