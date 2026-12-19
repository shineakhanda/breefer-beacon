# `@breefer/node-schedule-trigger`

## Purpose

Starts a workflow automatically on a recurring interval. The Breefer Beacon server polls saved workflows with the scheduler and enqueues runs in `schedule` mode.

## Parameters

| Name              | Type      | Required | Default | Description                                      |
| ----------------- | --------- | -------- | ------- | ------------------------------------------------ |
| `intervalSeconds` | `number`  | Yes      | `300`   | How often the workflow runs (5–604800 seconds).  |
| `runOnStart`      | `boolean` | No       | `false` | Fire once immediately when the scheduler starts. |

## Outputs

- **`main`** (`json`): `{ scheduledAt, intervalSeconds, correlationId, ...input }`.

## Disabling the Scheduler

Set `BREEFER_SCHEDULER_ENABLED=false` to disable automatic scheduled runs entirely.
