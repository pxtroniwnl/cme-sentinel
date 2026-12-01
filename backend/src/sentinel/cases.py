from __future__ import annotations

import json
import os
from datetime import datetime
from pathlib import Path
from typing import Callable

from sentinel.build import cme_payload, donki_fetch, utcnow
from sentinel.http import SourceError
from sentinel.spaceweather import _iso

CASES = [
    {
        "id": "gannon-2024",
        "start": "2024-05-01",
        "end": "2024-05-15",
        "focus": "2024-05-10",
        "title_es": "Tormenta Gannon",
        "title_en": "Gannon storm",
        "summary_es": "DONKI registra 69 CMEs en esta ventana y el modelo WSA-ENLIL estimó llegada a la Tierra para 20 de ellas. Varias CMEs lanzadas entre el 8 y el 9 de mayo llegaron el 10 de mayo y desataron una tormenta geomagnética con Kp máximo de 9.",
        "summary_en": "DONKI lists 69 CMEs in this window, and the WSA-ENLIL model estimated an Earth arrival for 20 of them. Several CMEs launched on 8–9 May arrived on 10 May and triggered a geomagnetic storm with a maximum Kp of 9.",
    },
    {
        "id": "starlink-2022",
        "start": "2022-01-25",
        "end": "2022-02-08",
        "focus": "2022-02-03",
        "title_es": "Pérdida de satélites Starlink",
        "title_en": "Starlink satellite loss",
        "summary_es": "La CME del 29 de enero de 2022, a unos 628 km/s, provocó una tormenta geomagnética que empezó el 3 de febrero con Kp máximo de 5. Ese día se lanzó un lote de satélites Starlink a una órbita baja, y la mayor resistencia atmosférica hizo reentrar a la mayoría.",
        "summary_en": "The CME of 29 January 2022, at about 628 km/s, caused a geomagnetic storm that began on 3 February with a maximum Kp of 5. A batch of Starlink satellites was launched into a low orbit that day, and the extra atmospheric drag made most of them re-enter.",
    },
    {
        "id": "st-patrick-2015",
        "start": "2015-03-10",
        "end": "2015-03-24",
        "focus": "2015-03-17",
        "title_es": "Tormenta de San Patricio",
        "title_en": "St. Patrick's Day storm",
        "summary_es": "La CME del 15 de marzo de 2015, a unos 750 km/s, llegó a la Tierra el 17 de marzo. Desató una tormenta geomagnética con Kp máximo de 8.",
        "summary_en": "The CME of 15 March 2015, at about 750 km/s, reached Earth on 17 March. It triggered a geomagnetic storm with a maximum Kp of 8.",
    },
    {
        "id": "sep-2017",
        "start": "2017-09-01",
        "end": "2017-09-15",
        "focus": "2017-09-07",
        "title_es": "Tormentas de septiembre de 2017",
        "title_en": "September 2017 storms",
        "summary_es": "La CME del 6 de septiembre de 2017, a unos 1238 km/s, causó tormentas geomagnéticas el 7 y el 8 de septiembre, ambas con Kp máximo de 8. El 10 de septiembre otra CME de unos 2650 km/s salió por el limbo oeste del Sol y DONKI no le asocia ninguna tormenta.",
        "summary_en": "The CME of 6 September 2017, at about 1238 km/s, caused geomagnetic storms on 7 and 8 September, both with a maximum Kp of 8. On 10 September another CME at about 2650 km/s left the Sun's west limb, and DONKI links no storm to it.",
    },
    {
        "id": "oct-2024",
        "start": "2024-10-01",
        "end": "2024-10-15",
        "focus": "2024-10-10",
        "title_es": "Tormenta de octubre de 2024",
        "title_en": "October 2024 storm",
        "summary_es": "La CME del 9 de octubre de 2024, a unos 1509 km/s, llegó a la Tierra el 10 de octubre y desató una tormenta geomagnética con Kp máximo de 8,67. Pocos días antes, la CME del 3 de octubre había causado otra tormenta con Kp 7,33.",
        "summary_en": "The CME of 9 October 2024, at about 1509 km/s, reached Earth on 10 October and triggered a geomagnetic storm with a maximum Kp of 8.67. A few days earlier, the CME of 3 October had caused another storm with Kp 7.33.",
    },
    {
        "id": "jul-2012",
        "start": "2012-07-19",
        "end": "2012-07-31",
        "focus": "2012-07-23",
        "title_es": "La CME de julio de 2012 que no golpeó la Tierra",
        "title_en": "The July 2012 CME that missed Earth",
        "summary_es": "La CME del 23 de julio de 2012 salió a unos 3435 km/s, la más rápida de esta selección, desde una longitud de 144° respecto a la dirección de la Tierra. No iba hacia la Tierra, y DONKI no registra ninguna tormenta geomagnética en esta ventana.",
        "summary_en": "The CME of 23 July 2012 left the Sun at about 3435 km/s, the fastest in this selection, at a longitude of 144° from the Earth direction. It was not headed for Earth, and DONKI records no geomagnetic storm in this window.",
    },
]


def write_cases(out: Path, fetch: Callable[[str], object] = donki_fetch,
                now: Callable[[], datetime] = utcnow) -> dict:
    cases = []
    for case in CASES:
        p = cme_payload(fetch, case["start"], case["end"], now)
        for key in ("source", "storms_source", "flares_source"):
            if not p[key]["ok"]:
                raise SourceError(f"{case['id']}: {p[key]['error']}")
        cases.append({**case, "cmes": p["cmes"], "storms": p["storms"]})
    result = {"generated_at": _iso(now()), "cases": cases}
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, out)
    return result
