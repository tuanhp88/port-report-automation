#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Regression guard for khp_worker.py using known T4 sample data."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER = ROOT / "worker" / "khp_worker.py"
TEMPLATE = ROOT / "templates" / "BAO CAO TONG.xlsx"
EMPLOYEE_TEMPLATE = ROOT / "templates" / "nhanvien.xlsx"
SAMPLE_ROOT = Path(r"C:\Users\tuan\Desktop\bcg\file dữ liệu test báo cáo tổng\T4")

INPUTS = {
    "smp": str(SAMPLE_ROOT / "SMP T4.xlsx"),
    "catos_nang_hang": str(SAMPLE_ROOT / "CATOS" / "NH-T4.xlsx"),
    "catos_ha_hang": str(SAMPLE_ROOT / "CATOS" / "HH-T4.xlsx"),
    "catos_dich_vu": str(SAMPLE_ROOT / "CATOS" / "DV-T4.xlsx"),
    "vtos_nang_ha_gal": str(SAMPLE_ROOT / "VTOS" / "NHVTOSGAL-T4.xlsx"),
    "vtos_nang_ha_nhi": str(SAMPLE_ROOT / "VTOS" / "NHVTOSNHI-T4.xlsx"),
}

EXPECTED_SMP_OVERALL = {
    "smp_lay_nguyen": 32725,
    "smp_ha_bai": 23886,
    "smp_nang_rong": 9160,
    "smp_ha_rong": 9629,
    "smp_dich_vu": 5574,
}

EXPECTED_SMP_BY_AREA = {
    "ttdvkh": {"smp_lay_nguyen": 17665, "smp_ha_bai": 423, "smp_nang_rong": 200, "smp_ha_rong": 500, "smp_dich_vu": 822},
    "ndv": {"smp_lay_nguyen": 12817, "smp_ha_bai": 1873, "smp_nang_rong": 606, "smp_ha_rong": 4618, "smp_dich_vu": 2279},
    "nhi": {"smp_lay_nguyen": 1407, "smp_ha_bai": 386, "smp_nang_rong": 272, "smp_ha_rong": 1258, "smp_dich_vu": 356},
    "gal": {"smp_lay_nguyen": 0, "smp_ha_bai": 0, "smp_nang_rong": 3, "smp_ha_rong": 47, "smp_dich_vu": 0},
}

EXPECTED_TOS_BY_AREA = {
    "ttdvkh": {"tos_nang_hang": 302, "tos_ha_hang": 0, "tos_nang_rong": 2, "tos_ha_rong": 0, "tos_dich_vu": 91, "shipside": 0},
    "ndv": {"tos_nang_hang": 898, "tos_ha_hang": 335, "tos_nang_rong": 406, "tos_ha_rong": 21, "tos_dich_vu": 677, "shipside": 11514},
    "nhi": {"tos_nang_hang": 26, "tos_ha_hang": 29, "tos_nang_rong": 57, "tos_ha_rong": 44, "tos_dich_vu": 0, "shipside": 0},
    "gal": {"tos_nang_hang": 0, "tos_ha_hang": 0, "tos_nang_rong": 10, "tos_ha_rong": 12, "tos_dich_vu": 0, "shipside": 162},
}


def assert_equal(name: str, actual: object, expected: object) -> None:
    if actual != expected:
        raise AssertionError(f"{name} mismatch\nactual={actual!r}\nexpected={expected!r}")


def main() -> int:
    missing = [path for path in [WORKER, TEMPLATE, EMPLOYEE_TEMPLATE, *map(Path, INPUTS.values())] if not path.exists()]
    if missing:
        raise FileNotFoundError("Missing regression input(s): " + ", ".join(str(path) for path in missing))

    with tempfile.TemporaryDirectory(prefix="khp-worker-regression-") as temp_name:
        temp_dir = Path(temp_name)
        output = temp_dir / "bao-cao-tong-regression.xlsx"
        report = temp_dir / "bao-cao-tong-regression.json"
        cmd = [
            sys.executable,
            str(WORKER),
            "--report-type",
            "total",
            "--template",
            str(TEMPLATE),
            "--employee-template",
            str(EMPLOYEE_TEMPLATE),
            "--output",
            str(output),
            "--report-json",
            str(report),
            "--job-temp",
            str(temp_dir / "job-temp"),
            "--inputs-json",
            json.dumps(INPUTS, ensure_ascii=False),
        ]
        result = subprocess.run(cmd, text=True, capture_output=True, encoding="utf-8", errors="replace", timeout=180)
        if result.returncode != 0:
            print(result.stdout)
            print(result.stderr, file=sys.stderr)
            return result.returncode
        payload = json.loads(report.read_text(encoding="utf-8"))
        assert_equal("ok", payload.get("ok"), True)
        assert_equal("smp_overall", payload.get("smp_overall"), EXPECTED_SMP_OVERALL)
        assert_equal("smp_by_area", payload.get("smp_by_area"), EXPECTED_SMP_BY_AREA)
        assert_equal("tos_by_area", payload.get("tos_by_area"), EXPECTED_TOS_BY_AREA)
    print("worker regression passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
