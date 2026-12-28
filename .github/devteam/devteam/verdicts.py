from __future__ import annotations

import shutil
from pathlib import Path
from typing import List

from devteam import tasks
from devteam.config import Config
from devteam.errors import Refused
from devteam.git import Git
from devteam.integration import base_tip
from devteam.store import Store
from devteam.tasks import MAX_ROUNDS, Task

FIELDS = {"commit", "result", "ran", "criteria", "findings"}


def record(git: Git, store: Store, task: Task, verdict: dict, folder: Path) -> str:
    """Accepts a verifier's verdict only when it carries its own proof."""
    unknown = sorted(set(verdict) - FIELDS)
    if unknown:
        raise Refused(f"The verdict has unknown fields: {', '.join(unknown)}")
    commit = tasks.head(git, task)
    _require_same_code(git, verdict, commit)
    result = verdict.get("result")
    if result == "pass":
        message = _record_pass(store, task, verdict, commit, folder)
    elif result == "fail":
        message = _record_fail(task, verdict)
    else:
        raise Refused('result must be "pass" or "fail".')
    store.save("verdicts", commit, {**verdict, "task": task.id})
    tasks.save(store, task)
    return message


def _require_same_code(git: Git, verdict: dict, commit: str) -> None:
    if verdict.get("commit") != commit:
        raise Refused(f"The verdict is for {verdict.get('commit')}, but the branch is at {commit}.")
    if git.commit("HEAD") != commit:
        raise Refused("Run this from the worktree where that commit was verified.")
    if not git.is_clean():
        raise Refused(
            "Files changed while verifying, so what ran is not what was committed. "
            "Restore them, or report the missing change as a finding."
        )


def _record_pass(store: Store, task: Task, verdict: dict, commit: str, folder: Path) -> str:
    if _blocking(verdict):
        raise Refused("A pass can't carry a blocking finding. Fail it, or show why the finding is wrong.")
    if task.kind == "code" and not verdict.get("ran", "").strip():
        raise Refused("No run means no pass. Say in \"ran\" what was started and what was done in it.")
    proof = _proof_for_each_criterion(task, verdict, folder)
    keep = store.evidence_folder(commit)
    keep.mkdir(parents=True, exist_ok=True)
    for number, path in enumerate(proof, start=1):
        shutil.copy2(path, keep / f"{number}-{path.name}")
    task.status = "verified"
    return f"{task.id} passed at {commit[:10]}. Proof kept in {keep}"


def _proof_for_each_criterion(task: Task, verdict: dict, folder: Path) -> List[Path]:
    answers = {answer.get("text"): answer for answer in verdict.get("criteria", [])}
    problems, proof = [], []
    for criterion in task.criteria:
        answer = answers.get(criterion)
        if answer is None:
            problems.append(f"not answered: {criterion}")
            continue
        if answer.get("result") != "pass":
            problems.append(f"did not pass: {criterion}")
            continue
        path = folder / answer.get("evidence", "")
        if not path.is_file() or path.stat().st_size == 0:
            problems.append(f"no proof file: {criterion}")
            continue
        proof.append(path)
    if problems:
        raise Refused("This can't be a pass:\n- " + "\n- ".join(problems))
    return proof


def _blocking(verdict: dict) -> List[dict]:
    return [finding for finding in verdict.get("findings", []) if finding.get("blocking")]


def _record_fail(task: Task, verdict: dict) -> str:
    blocking = _blocking(verdict)
    if not blocking:
        raise Refused("A fail needs at least one blocking finding.")
    unproven = [finding.get("what", "?") for finding in blocking if not finding.get("proof")]
    if unproven:
        raise Refused("These findings have no proof, so they can't block:\n- " + "\n- ".join(unproven))
    task.rounds += 1
    if task.rounds >= MAX_ROUNDS:
        task.status = "parked"
        task.note = f"failed verification {task.rounds} times"
        return f"{task.id} failed round {task.rounds}. That is the limit: it is parked."
    task.status = "building"
    advice = "Send it back to its builder." if task.rounds == 1 else "Give it to a stronger model or split it."
    return f"{task.id} failed round {task.rounds} of {MAX_ROUNDS}. {advice}"


def is_verified(store: Store, commit: str) -> bool:
    verdict = store.load("verdicts", commit)
    return verdict is not None and verdict["result"] == "pass"


def record_review(git: Git, store: Store, task: Task, decision: str, notes: str) -> str:
    commit = tasks.head(git, task)
    _save_review(store, commit, task.id, decision, notes)
    if decision == "reject":
        task.status = "building"
        tasks.save(store, task)
    return f"{task.id}: second review {decision} at {commit[:10]}"


def record_release_review(git: Git, store: Store, settings: Config, decision: str, notes: str) -> str:
    commit = base_tip(git, settings)
    _save_review(store, commit, "release", decision, notes)
    return f"release: review {decision} at {commit[:10]}"


def _save_review(store: Store, commit: str, what: str, decision: str, notes: str) -> None:
    if decision not in ("approve", "reject"):
        raise Refused("The decision must be approve or reject.")
    if not notes.strip():
        raise Refused("Say in --notes what was checked. The person approving will read it.")
    store.save("reviews", commit, {"what": what, "decision": decision, "notes": notes})


def second_review(store: Store, commit: str) -> dict:
    return store.load("reviews", commit) or {}
