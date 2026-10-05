from __future__ import annotations

import logging
from collections.abc import Callable

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


def refresh_omni_index() -> None:
    logger.info("omni index refresh")


def refresh_donki_index() -> None:
    logger.info("donki index refresh")


def start_scheduler() -> BackgroundScheduler:
    global _scheduler
    if _scheduler is not None:
        return _scheduler
    scheduler = BackgroundScheduler()
    scheduler.add_job(
        refresh_omni_index,
        CronTrigger(hour=6),
        id="refresh_omni_index",
        replace_existing=True,
    )
    scheduler.add_job(
        refresh_donki_index,
        CronTrigger(hour=7),
        id="refresh_donki_index",
        replace_existing=True,
    )
    scheduler.start()
    _scheduler = scheduler
    logger.info("scheduler iniciado con %d jobs", len(scheduler.get_jobs()))
    return scheduler


def stop_scheduler() -> None:
    global _scheduler
    if _scheduler is None:
        return
    _scheduler.shutdown(wait=False)
    _scheduler = None


def register(job: Callable[[], None], cron: str, job_id: str) -> None:
    if _scheduler is None:
        raise RuntimeError("scheduler no iniciado")
    _scheduler.add_job(job, CronTrigger.from_crontab(cron), id=job_id, replace_existing=True)
