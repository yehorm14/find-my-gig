from __future__ import annotations

from typing import List

from devteam import checks, models, tasks, verdicts
from devteam.git import Git
from devteam.store import Store
from devteam.tasks import Task


def waiting(git: Git, store: Store) -> str:
    """Everything a person needs to decide on held work, without opening the code first."""
    held = [task for task in tasks.everything(store) if task.status == "held"]
    if not held:
        return "Nothing is waiting for you."
    return "\n\n".join(_held(git, store, task) for task in held)


def _held(git: Git, store: Store, task: Task) -> str:
    commit = tasks.head(git, task)
    verdict = store.load("verdicts", commit) or {}
    review = verdicts.second_review(store, commit)
    lines = [
        f"## {task.title}",
        f"- Why it waits: {task.note}",
        f"- Checked by running it: {verdict.get('ran', 'not run, it only changes text')}",
        *(f"  - {answer['text']}: {answer['result']}" for answer in verdict.get("criteria", [])),
        f"- Second review: {review.get('notes', 'none')}",
        f"- Proof: {store.evidence_folder(commit)}",
        f"- Read the change: git diff {git.run('merge-base', 'HEAD', commit)[:10]} {commit[:10]}",
        f"- To approve exactly this version, type: /dev-team:approve {task.id}",
    ]
    return "\n".join(lines)


def task_line(task: Task) -> str:
    risk = " (high risk)" if task.risk == "high" else ""
    note = f": {task.note}" if task.note else ""
    return f"{task.status:9} {task.id}{risk}{note}"


def release(git: Git, store: Store, released: str, tip: str, strangers: List[str], results: List[checks.Result]) -> str:
    inside = [task for task in tasks.everything(store)
              if task.merged_as and git.is_ancestor(task.merged_as, tip) and not git.is_ancestor(task.merged_as, released)]
    parts = ["## What changes", *(_released(store, git, task) for task in inside)]
    if strangers:
        parts += ["", "## Approved by hand", *(f"- {line}" for line in strangers)]
    promises = [models.load(git.path, name)["rule"] for name in models.names(git.path)]
    if promises:
        parts += ["", "## Rules proved with TLA+", *(f"- {rule}" for rule in promises)]
    parts += ["", "## Checks on this exact commit", *(f"- {result.name}: passed" for result in results)]
    held = [task for task in tasks.everything(store) if task.status == "held"]
    if held:
        parts += ["", "## Waiting for you, not in this release",
                  *(f"- {task.title}: {task.note}. Approve with `/dev-team:approve {task.id}`" for task in held)]
    return "\n".join(parts)


def _released(store: Store, git: Git, task: Task) -> str:
    verdict = store.load("verdicts", git.commit(f"{task.merged_as}^2") or "") or {}
    checked = "".join(f"\n  - {answer['text']}" for answer in verdict.get("criteria", []))
    issue = f" (#{task.issue})" if task.issue else ""
    return f"- **{task.title}**{issue}, {task.risk} risk{checked}"
