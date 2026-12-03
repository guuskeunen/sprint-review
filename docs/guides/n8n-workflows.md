# A sprint review of your n8n workflows

If your team builds in [n8n](https://n8n.io) rather than in code, sprint-review can make the deck from your workflow changes. It reads them from git, so the workflows need to be in a git repository first. This guide covers getting them there, the config, and what the AI gets to see.

This is about reviewing work done *in* n8n. To have n8n *make* the review on a schedule, see [running it as a web service](../server.md#from-n8n).

## 1. Get the workflows into git

You need one JSON file per workflow in a folder of a git repository, with a commit each time they change. Any of these works:

- **n8n's source control (Environments)**, on n8n plans that include it. Connect the instance to a git repository and push from n8n: workflows go to `workflows/<id>.json`, one file each.
- **The n8n command line**, on a self-hosted instance. Export every workflow as its own file, then commit, for example from a nightly cron job:

  ```bash
  n8n export:workflow --backup --output=workflows/
  git add workflows && git commit -m "Workflows of $(date +%F)" && git push
  ```

- **The n8n API**, from a small scheduled workflow or script that reads each workflow from `GET /api/v1/workflows` and commits it as its own file.

A single file that holds every workflow can't be compared per workflow. Export them one per file.

## 2. Configure

In the repository with the workflows, run `npx @guuskeunen/sprint-review init`, then add:

```yaml
product:
  name: Finance automations
  description: the n8n workflows the finance team runs on, such as syncing invoices from the ERP

onlyPaths: [workflows/]       # only commits that change workflows
n8n:
  workflows: [workflows/]     # describe what changed in each workflow
```

- [`onlyPaths`](../configuration.md#onlypaths) leaves out every commit that doesn't touch the folder. Leave it out when the repository also holds code that belongs in the same review.
- [`n8n.workflows`](../configuration.md#n8n) is what makes the deck worth reading. n8n's own commits say little ("Updated 3 workflows"), and sprint-review never sends diffs. With this set, each commit gets a line on what changed in each workflow it touched.

A product description that says who uses the workflows helps the AI write for that team.

## 3. Run

```bash
npx @guuskeunen/sprint-review --dry-run     # which commits are read, and the cost
npx @guuskeunen/sprint-review               # the deck
```

## What the AI gets

For a commit "Updated 2 workflows", the AI reads something like:

> n8n workflow "Invoice sync": turned on; added "Notify finance" (Slack); renamed "Every day" to "Every hour"; changed "Every hour" (Schedule Trigger: rule).
> New n8n workflow "Lead intake": 2 nodes, "Form submitted" (Form Trigger), "Create contact" (Hubspot).

It covers workflows added and removed, and in a workflow: nodes added, removed, renamed, changed or turned off, connections between nodes, the workflow turned on or off, its settings and tags.

- **Names only.** The workflow's name, its nodes' names and types, and the *names* of the settings that changed (`url`, `rule`). Setting values never go to the AI: they can hold URLs, queries or keys. See [security](../security.md).
- **Layout is ignored.** Moving nodes around or a new version id is no change. A commit that only did that is left out of the review.
- Sticky notes and JSON files that are no n8n workflow are skipped.

## Getting a better deck

- **Name your nodes.** "Notify finance" tells the AI what a step is for; "Slack1" doesn't. Node names are the best context it gets, as the schedule example above shows.
- **Write a line in the commit when you can.** With source control, n8n asks for a commit message on push: "Finance gets a Slack message after each invoice sync" says why, which the workflow can't.
- Everything else works as for code: a [roadmap](../configuration.md#roadmap), [screenshots](../screenshots.md) of what the workflows produce, and [scheduling it](../github-action.md).
