from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional

from devteam.config import Config
from devteam.errors import BaseMoved, Refused
from devteam.git import Git
from devteam.integration import base_tip, fetch


@dataclass(frozen=True)
class Plan:
    """A tested merge commit, and the exact base branch commit it was tested on."""

    base: str
    candidate: str
    tested: str
    branch: str
    title: str
    message: str


def land(git: Git, config: Config, plan: Plan) -> str:
    """Moves the base branch to the tested commit, but only if nobody moved it since."""
    ways = {"push": _push, "pr": _pull_request, "local": _local}
    commit = ways[config.land](git, config, plan)
    _follow(git, config.base_branch, commit)
    return commit


def _local(git: Git, config: Config, plan: Plan) -> str:
    holder = _worktree_on(git, config.base_branch)
    moved = (
        holder.ok("merge", "--quiet", "--ff-only", plan.tested) if holder
        else git.ok("update-ref", f"refs/heads/{config.base_branch}", plan.tested, plan.base)
    )
    if not moved:
        raise _why_not(git, config, plan, "the local branch could not be moved. Are there uncommitted changes on it?")
    return plan.tested


def _push(git: Git, config: Config, plan: Plan) -> str:
    if not git.has_remote():
        raise Refused('There is no "origin" to push to. Set "land" to "local" in .claude/dev-team.json.')
    try:
        git.run("push", "--quiet", "origin", f"{plan.tested}:refs/heads/{config.base_branch}")
    except Refused as error:
        raise _why_not(git, config, plan, str(error))
    fetch(git)
    return plan.tested


def _why_not(git: Git, config: Config, plan: Plan, reason: str) -> Refused:
    fetch(git)
    if base_tip(git, config) != plan.base:
        return BaseMoved(f"{config.base_branch} moved during the checks.")
    return Refused(f"Could not land on {config.base_branch}: {reason}")


def _pull_request(git: Git, config: Config, plan: Plan) -> str:
    git.run("push", "--quiet", "--force-with-lease", "origin", f"{plan.candidate}:refs/heads/{plan.branch}")
    number = _open_pull_request(git, config, plan)
    fetch(git)
    if base_tip(git, config) != plan.base:
        raise BaseMoved(f"{config.base_branch} moved during the checks.")
    try:
        merged = _gh(git, "--method", "PUT", f"pulls/{number}/merge", "merge_method=merge",
                     f"sha={plan.candidate}", f"commit_title={plan.title}", f"commit_message={plan.message}")
    except Refused as error:
        raise _why_not(git, config, plan, f"GitHub refused pull request {number}: {error}")
    fetch(git)
    if git.tree(merged["sha"]) != git.tree(plan.tested):
        raise Refused(
            f"{config.base_branch} moved in the moment GitHub merged pull request {number}, so {merged['sha'][:10]} "
            "holds a combination nobody tested. Run the checks on it now, and revert it if they fail."
        )
    return merged["sha"]


def _open_pull_request(git: Git, config: Config, plan: Plan) -> int:
    owner = git.run("remote", "get-url", "origin").rstrip("/").split("/")[-2].split(":")[-1]
    existing = _gh(git, "--method", "GET", "pulls", f"head={owner}:{plan.branch}", f"base={config.base_branch}")
    if existing:
        return existing[0]["number"]
    created = _gh(git, "--method", "POST", "pulls", f"title={plan.title}", f"head={plan.branch}",
                  f"base={config.base_branch}", f"body={plan.message}")
    return created["number"]


def _gh(git: Git, *args: str):
    flags, route, fields = args[:2], args[2], args[3:]
    command = ["gh", "api", *flags, f"repos/{{owner}}/{{repo}}/{route}"]
    for field in fields:
        command += ["-f", field]
    done = subprocess.run(command, cwd=git.path, capture_output=True, text=True)
    if done.returncode != 0:
        raise Refused((done.stderr or done.stdout).strip())
    return json.loads(done.stdout)


def _worktree_on(git: Git, branch: str) -> Optional[Git]:
    folder = ""
    for line in _worktree_lines(git):
        if line.startswith("worktree "):
            folder = line[len("worktree "):]
        elif line == f"branch refs/heads/{branch}":
            return Git(Path(folder))
    return None


def _worktree_lines(git: Git) -> List[str]:
    return git.lines("worktree", "list", "--porcelain")


def _follow(git: Git, branch: str, commit: str) -> None:
    """Brings the local copy of a shared branch along when that loses nothing."""
    current = git.commit(f"refs/heads/{branch}")
    if current == commit or (current and not git.is_ancestor(current, commit)):
        return
    holder = _worktree_on(git, branch)
    if holder:
        holder.ok("merge", "--quiet", "--ff-only", commit)
    elif current:
        git.ok("update-ref", f"refs/heads/{branch}", commit, current)
    else:
        git.ok("branch", "--no-track", branch, commit)
