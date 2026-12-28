# Push Policy — Veinforge

Agents may push updates directly to `main` under this condition:

- A backup of a known-working state must exist from within the last hour.
- Goal: never lose more than one hour of progress on a bad push.

Preferred backup methods (any one is fine):
- Git tag or branch named `backup/YYYYMMDD-HHMM` or `working-YYYYMMDD-HHMM`
- GitHub release or snapshot commit that can be restored quickly
- Local or CI artifact of a passing build

Before pushing to main, confirm the backup timestamp is < 60 minutes old.
