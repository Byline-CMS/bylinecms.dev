---
title: "Release-phase core storage migrations — downstream setup brief"
path: "release-phase-core-migrations-brief"
summary: "How a host application adds the release-phase byline storage migrate --online-only job, so qualified core storage steps apply automatically on deploy."
---

# Release-phase core storage migrations — downstream setup brief

Companions:

- [Core storage migrations spec](./2026-11-19-core-storage-migrations-spec.md) — §"Scheduled updates with live writers" and "Startup-only hosts" define this job.
- [CLI storage commands](../docs/01-getting-started/01-cli.md) — `byline storage status`, `adopt` and `migrate`.

Draft, for review. It applies to every adopted host installation and names none. When it is accepted, the generic part becomes a section of the CLI documentation, and each host keeps a short checklist in its own repository.

## 1. Why this is needed

Byline never applies core storage DDL at application startup. Startup checks the core migration journal with read-only runtime credentials. When a step is pending, startup refuses with "Core storage is at N; runtime needs N+1", and the application does not start.

Search, extraction and analytics are different. Each owns its own migration stream and migrates at boot, which is why core storage can look as if it does the same.

Core steps apply automatically only through a release-phase job. The job runs once per deploy, before new instances take traffic:

```sh
byline storage migrate --database postgres --online-only \
  --deployed-adapter-version <release still serving traffic>
```

It applies the pending steps only if every one of them is classified online and has been tested against each declared serving release. Otherwise it changes nothing and exits non-zero, which stops the deploy so that the old release keeps serving. When nothing is pending, it prints `Core storage is current.` and exits 0. Adding the job now is therefore safe: it has no effect until a release ships a numbered step.

## 2. What a host needs

| Item | Detail |
|---|---|
| CLI in the deploy image | `@byline/cli` at exactly the same version as the host's `@byline/db-postgres`. The CLI refuses a host adapter version mismatch. |
| Runtime connection | The existing `BYLINE_DB_POSTGRES_CONNECTION_STRING`. The job checks that it and the migration connection reach the same database. |
| Migration connection | `BYLINE_MIGRATION_DATABASE_URL`: a direct (session) connection, not a transaction or statement pooler, using a DDL-capable role, with a database name in the path. Each installation already has a DDL-capable role and a direct connection by default. Set it as a deploy-time secret available to the release job. |
| Deployed release inventory | One `--deployed-adapter-version <x.y.z>` for each Byline release still serving traffic or running workers while the job runs. For an ordinary rolling deploy, that is the release currently live. An omitted or untested serving release blocks automatic advancement, as intended. |
| Run order | After the new image is built and before any new instance receives traffic. The job must finish successfully first. |

**Credentials.** The core storage spec recommends keeping DDL credentials to the job. If the runtime role is already the DDL-capable role, the two URLs may be identical and the job still works. Separating them later, with a runtime role that has no DDL rights, is a hardening step and not a prerequisite.

## 3. Fly.io shape

Fly's `release_command` runs once in a temporary machine built from the new image, before the rollout, and a non-zero exit aborts the deploy:

```toml
[deploy]
  release_command = "sh -c 'cd /app/apps/webapp && npx byline storage migrate --database postgres --online-only --deployed-adapter-version $BYLINE_DEPLOYED_ADAPTER_VERSION'"
```

- Set `BYLINE_MIGRATION_DATABASE_URL` with `fly secrets set`. Release machines receive the app's secrets.
- **The serving version.** The command needs the Byline release currently live. Fly does not provide it, so the deploy has to supply it. Three ways to do that, in order of preference:
  1. a deploy wrapper script that reads the live release from the deployment's own record (for example, the version file the host bumps on deploy) and passes it as `--env BYLINE_DEPLOYED_ADAPTER_VERSION=…` to `fly deploy`;
  2. a secret the deploy process updates after each successful rollout;
  3. a value set by hand in CI for each deploy.
- Run the command from the directory whose `package.json` declares `@byline/db-postgres`, so the CLI can resolve and compare the host adapter version.

Hosts without a release phase run the same command as a one-shot init job that completes before the application starts. They must not add migration code to application startup.

## 4. Rehearsal before relying on it

1. On a restored copy or a provider branch of the production database, set both URLs and run `byline storage status --database postgres`. Expect `current`, with the journal at the adopted checkpoint.
2. Run the release command by hand against that copy. Expect `Core storage is current.` and exit 0.
3. Deploy once with the release command in place while no core step is pending. Confirm in the deploy log that the release machine printed the target, the declared serving release and `Core storage is current.`.
4. When a release first ships an online core step, rehearse it on a branch first. The job should print the pending step, its classification and its tested releases, then apply it. Check that the old release keeps serving during the rollout.

## 5. What it does not cover

- **Fenced steps.** A fenced step still needs the supervised procedure: fence writers (on Fly, `fly machine cordon`, then stop), take a backup, run `byline storage migrate`, then deploy. The release job refuses it.
- **Adoption, repair and interrupted states.** These remain supervised operator actions.
- **Search, extraction and analytics streams.** They keep migrating at boot as they do today.
