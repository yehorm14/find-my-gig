from __future__ import annotations

from dataclasses import dataclass, field
from typing import List

from devteam import approvals, checks, combined, config, landing, tasks, verdicts
from devteam.config import Config
from devteam.errors import BaseMoved, ChecksFailed, Refused
from devteam.git import Git
from devteam.integration import base_tip, fetch
from devteam.store import Store
from devteam.tasks import Task

ATTEMPTS = 3


@dataclass
class Outcome:
    status: str
    commit: str
    reasons: List[str] = field(default_factory=list)
    results: List[checks.Result] = field(default_factory=list)


def integrate(git: Git, store: Store, task: Task) -> Outcome:
    """Tests a task together with the newest base branch, then lands exactly what was tested."""
    with store.only_one_integrator():
        for attempt in range(1, ATTEMPTS + 1):
            try:
                return _attempt(git, store, task)
            except BaseMoved:
                if attempt == ATTEMPTS:
                    raise
    raise AssertionError("unreachable")


def _attempt(git: Git, store: Store, task: Task) -> Outcome:
    fetch(git)
    candidate = tasks.head(git, task)
    settings = _settings(git, candidate)
    base = base_tip(git, settings)
    if git.is_ancestor(candidate, base):
        raise Refused(f"{task.id} has nothing that {settings.base_branch} doesn't have already.")
    changed = git.changed_files(base, candidate)
    reasons = tasks.reasons_for_high_risk(task, changed, settings)
    _require_verdicts(store, task, candidate, changed, reasons)

    message = _message(task, candidate, reasons)
    worktree = combined.merge(git, base, candidate, message)
    results = checks.run_all(worktree.path, config.load(worktree.path), base)
    if not checks.all_ok(results):
        raise ChecksFailed(
            f"{task.id} was fine alone but fails together with the newest {settings.base_branch}. "
            f"Nothing was merged.\n{checks.report(results)}"
        )
    if reasons and not approvals.is_approved(store, candidate):
        return _hold(store, task, candidate, reasons, results)

    title, _, body = message.partition("\n\n")
    commit = landing.land(git, settings, landing.Plan(
        base=base, candidate=candidate, tested=worktree.commit("HEAD"), branch=task.branch, title=title, message=body,
    ))
    task.status, task.merged_as = "merged", commit
    tasks.save(store, task)
    return Outcome("merged", commit, reasons, results)


def _settings(git: Git, candidate: str) -> Config:
    """The base branch's own settings, so a task can't loosen the rules it is judged by."""
    own = config.load_at(git, candidate)
    base = base_tip(git, own)
    return config.load_at(git, base) if config.is_committed(git, base) else own


def _require_verdicts(store: Store, task: Task, candidate: str, changed: List[str], reasons: List[str]) -> None:
    needs_no_run = task.kind == "docs" and tasks.is_only_prose(changed)
    if not needs_no_run and not verdicts.is_verified(store, candidate):
        raise Refused(f"{task.id} has no passing verdict for {candidate[:10]}. Send it to a verifier.")
    if reasons and verdicts.second_review(store, candidate).get("decision") != "approve":
        raise Refused(
            f"{task.id} is high risk ({'; '.join(reasons)}), so {candidate[:10]} needs a second review first."
        )


def _hold(store: Store, task: Task, candidate: str, reasons: List[str], results: List[checks.Result]) -> Outcome:
    task.status, task.note = "held", "; ".join(reasons)
    tasks.save(store, task)
    return Outcome("held", candidate, reasons, results)


def _message(task: Task, candidate: str, reasons: List[str]) -> str:
    issue = f"\nCloses #{task.issue}\n" if task.issue else ""
    return (
        f"Merge {task.title}\n{issue}\n"
        f"Dev-Team-Task: {task.id}\n"
        f"Dev-Team-Commit: {candidate}\n"
        f"Dev-Team-Risk: {'high' if reasons else 'normal'}"
    )
