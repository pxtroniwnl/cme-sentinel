import csv
import io

from sentinel.http import SourceError
from sentinel.orbit import perigee_apogee_km, regime

OMM_KEYS = (
    "OBJECT_NAME", "OBJECT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY",
    "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY",
    "EPHEMERIS_TYPE", "CLASSIFICATION_TYPE", "NORAD_CAT_ID", "ELEMENT_SET_NO",
    "REV_AT_EPOCH", "BSTAR", "MEAN_MOTION_DOT", "MEAN_MOTION_DDOT",
)


def build_catalog(omms: list[dict], satcat_csv: str) -> list[dict]:
    if not isinstance(omms, list) or not omms or not all(isinstance(o, dict) for o in omms):
        raise SourceError("GP: respuesta no es una lista de OMM")
    reader = csv.DictReader(io.StringIO(satcat_csv))
    if not {"NORAD_CAT_ID", "OBJECT_TYPE", "OWNER"} <= set(reader.fieldnames or ()):
        raise SourceError("SATCAT: encabezado inválido")
    satcat = {row["NORAD_CAT_ID"]: row for row in reader}
    out = []
    for omm in omms:
        try:
            perigee, apogee = perigee_apogee_km(omm["MEAN_MOTION"], omm["ECCENTRICITY"])
            norad = int(omm["NORAD_CAT_ID"])
            omm_min = {k: omm[k] for k in OMM_KEYS}
        except (ZeroDivisionError, KeyError, TypeError, ValueError):
            continue
        sat = satcat.get(str(norad), {})
        out.append({
            "id": norad,
            "name": omm["OBJECT_NAME"],
            "cospar": omm["OBJECT_ID"],
            "type": sat.get("OBJECT_TYPE") or "UNK",
            "owner": sat.get("OWNER") or "UNK",
            "regime": regime(perigee, apogee),
            "perigee_km": round(perigee, 1),
            "apogee_km": round(apogee, 1),
            "omm": omm_min,
        })
    if not out:
        raise SourceError("GP: ningún OMM válido")
    return out
