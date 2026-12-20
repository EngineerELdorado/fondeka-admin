# DigitalOcean deployments dashboard

Open **Deployments** in the dashboard menu, or `/dashboard/deployments`. Both the
current registered admin profile and the session must identify a full
SUPER_ADMIN. Ordinary ADMIN, other roles and restricted report profiles do not
mount the page or make deployment API requests. The backend remains the
authorization authority and rechecks the registered role on every call.

Deploy the backend from `infra/digitalocean-java-migration` and configure the
host controller before using this page. The dashboard reads status first. When
`enabled: false`, it shows **Deployment automation is not enabled**, disables the
trigger and does not request history. Opening the page never activates the
controller or runs a deployment. No frontend secret or additional environment
variable is introduced.

The serving panel uses the status endpoint's active revision, immutable image
and serving `candidateSlot`. Release progress is separate: it shows the selected
deployment's status, phase percentage, original reason and actor, source SHA,
timestamps, workflow link/jobs, Heroku evidence, slots and capacity snapshot.
Only SUCCEEDED is presented as deployed successfully. Failed/rolled-back 100%
progress remains a failure outcome; superseded/cancelled releases are not
labelled deployed. Nullable evidence stays unavailable, rather than inferred.

History uses the backend's `items`, `limit`, `offset` and `hasMore` without an
invented total. Select a release to read its progress/events. The selected ID
survives same-tab reloads; `?deploymentId=<uuid>` can open a known release. Event
updates use the last sequence, preserve gaps, and read successive pages until
empty. Very large backlogs continue on the next bounded poll without skipping
events.

The source is always the latest **main** commit. Enter a reason of 1–500
characters, then explicitly queue it. Before POST, the dashboard persists the
actor-scoped UUID and exact normalized reason in session storage. A failed
storage write prevents the POST. Acceptance is queued, not deployed. A lost or
unavailable response first reads the same UUID; a found request resumes
monitoring without POST. **Retry the same request** checks again and, if still
unconfirmed, reuses the saved UUID/reason. Inputs stay frozen while uncertain,
including after reload/navigation. No timeout or failed release automatically
generates a replacement request.

Conflicting UUID reuse remains frozen for investigation. Recovery requires the
matching ID, reason, ADMIN kind and requesting admin. Unreadable saved state is
not overwritten by history navigation. Session storage contains only the
request identity/reason and selected deployment ID, not events, build output,
machine tokens or provider credentials.

Active releases and their events poll every five seconds, slowing to fifteen
seconds while hidden and thirty seconds when unavailable. Terminal releases
stop once their remaining events are read. HTTP 403 (and 401) clears deployment
data and stops monitoring and writes. Refresh explicitly checks status/history
again; no polling path invokes a mutation.

DRAIN_BLOCKED and MANUAL_INTERVENTION link to the backend operations runbook.
There are no branch/image/command selectors, cancel, manual rollback,
environment editor or worker activation controls. The dashboard calls only the
authenticated Fondeka admin API; the machine token remains server-only.

Validation uses `scripts/deployments.test.cjs` with synthetic status, history,
events and triggers. No live deployment is requested during UI or automated
validation. Backend/controller rollout and activation are separate operations.
