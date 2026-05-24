#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""KHP offline report worker.

Important Vietnamese safety rules:
- never rely on terminal encoding for matching;
- normalize Vietnamese text with Unicode NFD before comparisons;
- write logs as UTF-8 JSON with ensure_ascii=False;
- do not infer file type from filename: UI slot decides source type.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import unicodedata
import zipfile
from pathlib import Path
from typing import Any

import pandas as pd
from openpyxl import load_workbook

BLOCKS = [
    {"name": "Nam Đình Vũ", "area": "NDV", "smp_prefix": "NDV", "header_row": 23, "start_row": 24, "end_row": 38},
    {"name": "Nam Hải ICD", "area": "NHI", "smp_prefix": "NHI", "header_row": 42, "start_row": 43, "end_row": 57},
    {"name": "GAL", "area": "GAL", "smp_prefix": "ASL", "header_row": 61, "start_row": 62, "end_row": 76},
]


DEFAULT_FILTER_CONFIG = {
    "surchargeLift": ["PT NÂNG HẠ", "PHỤ THU NÂNG HẠ"],
    "layNguyen": ["LẤY NGUYÊN", "NÂNG HÀNG"],
    "haBai": ["HẠ BÃI", "HẠ HÀNG"],
    "capRong": ["CẤP RỖNG", "NÂNG RỖNG"],
    "traRong": ["TRẢ RỖNG", "HẠ RỖNG"],
    "shipsidePtgn": ["BÃI SALAN", "BÃI-SALAN", "BAI SALAN", "BAI-SALAN"],
}

def _norm_filter_text(value: Any) -> str:
    if value is None:
        return ""
    s = str(value).strip().lower().replace("đ", "d").replace("Đ", "D")
    s = "".join(ch for ch in unicodedata.normalize("NFD", s) if unicodedata.category(ch) != "Mn")
    return " ".join(s.split())

def normalize_filter_config(raw: Any | None) -> dict[str, list[str]]:
    merged = {key: list(values) for key, values in DEFAULT_FILTER_CONFIG.items()}
    if isinstance(raw, dict):
        raw_filters = raw.get("filters", raw)
        if isinstance(raw_filters, dict):
            for key in merged:
                value = raw_filters.get(key)
                if isinstance(value, str):
                    items = [line.strip() for line in value.replace(";", "\n").splitlines()]
                elif isinstance(value, list):
                    items = [str(x).strip() for x in value]
                else:
                    continue
                cleaned = []
                seen = set()
                for item in items:
                    n = _norm_filter_text(item)
                    if n and n not in seen:
                        cleaned.append(item)
                        seen.add(n)
                if cleaned:
                    merged[key] = cleaned
    return {key: [_norm_filter_text(x) for x in values if _norm_filter_text(x)] for key, values in merged.items()}

FILTER_CONFIG = normalize_filter_config(None)

def set_filter_config(raw: Any | None) -> None:
    global FILTER_CONFIG
    FILTER_CONFIG = normalize_filter_config(raw)

def filter_contains(key: str, text: Any) -> bool:
    t = norm_text(text)
    return bool(t) and any(token in t for token in FILTER_CONFIG.get(key, []))

def filter_equals(key: str, text: Any) -> bool:
    t = norm_text(text)
    return bool(t) and t in set(FILTER_CONFIG.get(key, []))

INPUT_SLOTS = {
    "smp": {"label": "Dữ liệu SMP", "required": ["Số Pin", "Số container", "Phương án", "Người duyệt lệnh"]},
    "vtos_service_gal": {"label": "VTOS dịch vụ GAL", "kind": "vtos", "area": "GAL", "op": "dich_vu", "required": ["Người tạo", "Số lệnh", "Số container"]},
    "vtos_service_nhi": {"label": "VTOS dịch vụ NHI", "kind": "vtos", "area": "NHI", "op": "dich_vu", "required": ["Người tạo", "Số lệnh", "Số container"]},
    "vtos_dong_rut_gal": {"label": "VTOS đóng/rút GAL", "kind": "vtos", "area": "GAL", "op": "dich_vu", "required": ["Người tạo", "Số lệnh", "Số container"]},
    "vtos_dong_rut_nhi": {"label": "VTOS đóng/rút NHI", "kind": "vtos", "area": "NHI", "op": "dich_vu", "required": ["Người tạo", "Số lệnh", "Số container"]},
    "vtos_nang_ha_gal": {"label": "VTOS nâng/hạ GAL", "kind": "vtos_nang_ha", "area": "GAL", "required": ["Người tạo", "Tác nghiệp", "Số lệnh", "Số container"]},
    "vtos_nang_ha_nhi": {"label": "VTOS nâng/hạ NHI", "kind": "vtos_nang_ha", "area": "NHI", "required": ["Người tạo", "Tác nghiệp", "Số lệnh", "Số container"]},
    "catos_nang_hang": {"label": "CATOS nâng hàng", "kind": "catos_nh", "required": ["StaffCd", "FE", "Pickup Order No.", "Container No."]},
    "catos_dich_vu": {"label": "CATOS dịch vụ", "kind": "catos_dv", "required": ["Create User", "SSR No.", "Container No."]},
    "catos_ha_hang": {"label": "CATOS hạ hàng", "kind": "catos_hh", "required": ["Assigned User", "FE", "Job Order No (In)", "Container No.", "Delivery"]},
}


def emit_progress(percent: int, message: str) -> None:
    print(f"__KHP_PROGRESS__{percent}|{message}", file=sys.stderr, flush=True)


def norm_text(value: Any) -> str:
    if value is None:
        return ""
    s = str(value).strip().lower().replace("đ", "d").replace("Đ", "D")
    s = "".join(ch for ch in unicodedata.normalize("NFD", s) if unicodedata.category(ch) != "Mn")
    return " ".join(s.split())


def norm_code(value: Any) -> str:
    return norm_text(value).replace(" ", "")


def get_row_value(row: pd.Series, name: str, pos_1_based: int | None = None) -> Any:
    for col in row.index:
        if norm_text(col) == norm_text(name):
            return row.get(col, "")
    if pos_1_based is not None and len(row.index) >= pos_1_based:
        return row.iloc[pos_1_based - 1]
    return ""

def is_blank(value: Any) -> bool:
    return value is None or (isinstance(value, float) and pd.isna(value)) or str(value).strip() == "" or str(value).lower() == "nan"

def has_employee_code(rows: dict[str, dict[str, Any]], match_field: str, employee: Any) -> bool:
    emp = norm_code(employee)
    if not emp:
        return False
    return any(norm_code(row.get(match_field)) == emp for row in rows.values())


def add_total_counter(rows: dict[str, dict[str, Any]], match_field: str, employee: Any, op: str, amount: int = 1) -> None:
    emp = norm_code(employee)
    if not emp:
        return
    for row in rows.values():
        if norm_code(row.get(match_field)) == emp:
            row[op] = int(row.get(op, 0) or 0) + amount
            return

def add_total_unique(rows: dict[str, dict[str, Any]], match_field: str, employee: Any, op: str, key: Any) -> None:
    emp = norm_code(employee)
    key_s = str(key or "").strip()
    if not emp or not key_s:
        return
    for row in rows.values():
        if norm_code(row.get(match_field)) == emp:
            row.setdefault("_unique", {}).setdefault(op, set()).add(key_s)
            return

def load_total_employee_maps(employee_template: Path) -> dict[str, dict[str, str]]:
    """Load source-specific employee -> CTY/unit maps from nhanvien.xlsx.

    Do not merge aliases across sources:
    - SMP rows match NAME SMP -> CTY
    - CATOS rows match TEN KTOS -> CTY
    - VTOS NHI rows match TEN VTOS NHI -> CTY
    - VTOS GAL rows match TEN VTOS GAL -> CTY
    """
    wb = load_workbook(employee_template, data_only=True)
    ws = wb[wb.sheetnames[0]]
    headers = [cell.value for cell in ws[1]]
    header_idx = {norm_text(h): idx for idx, h in enumerate(headers) if h is not None}
    area_idx = header_idx.get("cty") or header_idx.get("don vi") or header_idx.get("?on vi")
    source_cols = {
        "smp": "name smp",
        "catos": "ten ktos",
        "vtos_nhi": "ten vtos nhi",
        "vtos_gal": "ten vtos gal",
    }
    missing = [label for label in source_cols.values() if label not in header_idx]
    if area_idx is None or missing:
        wb.close()
        raise ValueError("File nhanvien.xlsx phải có cột CTY và các cột NAME SMP, TEN KTOS, TEN VTOS NHI, TEN VTOS GAL")
    maps: dict[str, dict[str, str]] = {key: {} for key in source_cols}
    for excel_row in range(2, ws.max_row + 1):
        values = [ws.cell(excel_row, col).value for col in range(1, ws.max_column + 1)]
        area = norm_code(values[area_idx] if area_idx < len(values) else "")
        if not area:
            continue
        for key, label in source_cols.items():
            code_idx = header_idx[label]
            emp = norm_code(values[code_idx] if code_idx < len(values) else "")
            if emp:
                maps[key][emp] = area
    wb.close()
    return maps

def employee_area(employee_map: dict[str, str], employee: Any) -> str:
    return employee_map.get(norm_code(employee), "")

def inc_area(counter: dict[str, dict[str, int]], area: str, field: str, amount: int = 1) -> None:
    if area in counter:
        counter[area][field] += amount

def empty_total_smp_counts() -> dict[str, int]:
    return {
        "smp_lay_nguyen": 0,
        "smp_ha_bai": 0,
        "smp_nang_rong": 0,
        "smp_ha_rong": 0,
        "smp_dich_vu": 0,
    }

def smp_field_from_phuong_an(value: Any) -> str:
    if filter_contains("surchargeLift", value):
        return ""
    if filter_contains("layNguyen", value):
        return "smp_lay_nguyen"
    if filter_contains("haBai", value):
        return "smp_ha_bai"
    if filter_contains("capRong", value):
        return "smp_nang_rong"
    if filter_contains("traRong", value):
        return "smp_ha_rong"
    return "smp_dich_vu"

def count_total_smp_by_area(employee_map: dict[str, str], inputs: dict[str, str], temp_dir: Path) -> tuple[dict[str, int], dict[str, dict[str, int]]]:
    overall = empty_total_smp_counts()
    by_area = {area: empty_total_smp_counts() for area in ("ttdvkh", "ndv", "nhi", "gal")}
    p = inputs.get("smp")
    if not p:
        return overall, by_area
    df = read_table(Path(p), INPUT_SLOTS["smp"]["required"], temp_dir)
    for _, row in df.iterrows():
        container = get_row_value(row, "S? container", 9)
        if is_blank(container):
            continue
        field = smp_field_from_phuong_an(get_row_value(row, "Ph??ng ?n", 14))
        if not field:
            continue
        overall[field] += 1
        area = employee_area(employee_map, get_row_value(row, "Ng??i duy?t l?nh", 33))
        inc_area(by_area, area, field)
    return overall, by_area

def empty_total_tos_counts() -> dict[str, int]:
    return {
        "tos_nang_hang": 0,
        "tos_ha_hang": 0,
        "tos_nang_rong": 0,
        "tos_ha_rong": 0,
        "tos_dich_vu": 0,
        "shipside": 0,
    }

def count_total_tos_by_area(catos_employee_map: dict[str, str], vtos_nhi_employee_map: dict[str, str], vtos_gal_employee_map: dict[str, str], inputs: dict[str, str], temp_dir: Path) -> dict[str, dict[str, int]]:
    by_area = {area: empty_total_tos_counts() for area in ("ttdvkh", "ndv", "nhi", "gal")}

    def inc_catos(employee: Any, field: str) -> None:
        area = employee_area(catos_employee_map, employee)
        if area in ("ttdvkh", "ndv"):
            inc_area(by_area, area, field)

    def inc_vtos(file_area: str, employee: Any, field: str) -> None:
        area = ""
        if file_area == "nhi":
            area = employee_area(vtos_nhi_employee_map, employee)
        elif file_area == "gal":
            area = employee_area(vtos_gal_employee_map, employee)
        if area == "ttdvkh" or area == file_area:
            inc_area(by_area, area, field)

    p = inputs.get("catos_nang_hang")
    if p:
        df = read_table(Path(p), INPUT_SLOTS["catos_nang_hang"]["required"], temp_dir)
        for _, row in df.iterrows():
            if is_blank(get_row_value(row, "Container No.")):
                continue
            fe = str(get_row_value(row, "FE")).strip().upper()
            field = "tos_nang_hang" if fe == "F" else "tos_nang_rong" if fe == "E" else ""
            if field:
                inc_catos(get_row_value(row, "StaffCd"), field)

    p = inputs.get("catos_ha_hang")
    if p:
        df = read_table(Path(p), INPUT_SLOTS["catos_ha_hang"]["required"], temp_dir)
        for _, row in df.iterrows():
            if is_blank(get_row_value(row, "Container No.")):
                continue
            if norm_text(get_row_value(row, "Delivery")) == "direct delivery":
                if employee_area(catos_employee_map, get_row_value(row, "Assigned User")) == "ndv":
                    inc_area(by_area, "ndv", "shipside")
                continue
            fe = str(get_row_value(row, "FE")).strip().upper()
            field = "tos_ha_hang" if fe == "F" else "tos_ha_rong" if fe == "E" else ""
            if field:
                inc_catos(get_row_value(row, "Assigned User"), field)

    p = inputs.get("catos_dich_vu")
    if p:
        df = read_table(Path(p), INPUT_SLOTS["catos_dich_vu"]["required"], temp_dir)
        for _, row in df.iterrows():
            if is_blank(get_row_value(row, "Container No.")):
                continue
            inc_catos(get_row_value(row, "Create User"), "tos_dich_vu")

    for key in ("vtos_nang_ha_gal", "vtos_nang_ha_nhi"):
        p = inputs.get(key)
        if not p:
            continue
        df = read_table(Path(p), INPUT_SLOTS[key]["required"], temp_dir)
        file_area = INPUT_SLOTS[key]["area"].lower()
        for _, row in df.iterrows():
            if is_blank(get_row_value(row, "Số container", 9)):
                continue
            employee = get_row_value(row, "Người tạo", 2)
            if filter_contains("shipsidePtgn", get_row_value(row, "PTGN", 14)):
                inc_area(by_area, file_area, "shipside")
                continue
            tac_nghiep = get_row_value(row, "Tác nghiệp", 3)
            if filter_contains("layNguyen", tac_nghiep):
                inc_vtos(file_area, employee, "tos_nang_hang")
            elif filter_contains("haBai", tac_nghiep):
                inc_vtos(file_area, employee, "tos_ha_hang")
            elif filter_contains("capRong", tac_nghiep):
                inc_vtos(file_area, employee, "tos_nang_rong")
            elif filter_contains("traRong", tac_nghiep):
                inc_vtos(file_area, employee, "tos_ha_rong")

    for key in ("vtos_dong_rut_gal", "vtos_dong_rut_nhi", "vtos_service_gal", "vtos_service_nhi"):
        p = inputs.get(key)
        if not p:
            continue
        df = read_table(Path(p), INPUT_SLOTS[key]["required"], temp_dir)
        file_area = INPUT_SLOTS[key]["area"].lower()
        for _, row in df.iterrows():
            if is_blank(get_row_value(row, "Số container", 9)):
                continue
            inc_vtos(file_area, get_row_value(row, "Người tạo", 2), "tos_dich_vu")

    return by_area

def sum_area(rows: dict[str, dict[str, Any]], area: str, field: str) -> int:
    return 0

def fill_total_report(template: Path, employee_template: Path, output: Path, inputs: dict[str, str], report_json: Path, temp_dir: Path) -> dict:
    emit_progress(8, "Đang kiểm tra file đầu vào...")
    errors = validate_inputs(inputs, temp_dir)
    if errors:
        summary = {"ok": False, "errors": errors, "inputs": inputs, "reportType": "total"}
        report_json.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        return summary
    emit_progress(18, "Đang nạp mẫu báo cáo tổng...")
    employee_maps = load_total_employee_maps(employee_template)
    emit_progress(35, "Đang tính SMP...")
    smp_overall, smp_by_area = count_total_smp_by_area(employee_maps["smp"], inputs, temp_dir)
    emit_progress(65, "Đang tính CATOS/VTOS...")
    tos_by_area = count_total_tos_by_area(employee_maps["catos"], employee_maps["vtos_nhi"], employee_maps["vtos_gal"], inputs, temp_dir)
    emit_progress(88, "Đang ghi báo cáo tổng...")
    shutil.copy2(template, output)
    wb = load_workbook(output)
    ws = wb[wb.sheetnames[0]]
    area_cols_smp = {"ttdvkh": 4, "ndv": 5, "nhi": 6, "gal": 7}
    area_cols_tos = {"ttdvkh": 10, "ndv": 11, "nhi": 12, "gal": 13}
    smp_fields = ["smp_lay_nguyen", "smp_ha_bai", "smp_nang_rong", "smp_ha_rong", "smp_dich_vu"]
    tos_fields = ["tos_nang_hang", "tos_ha_hang", "tos_nang_rong", "tos_ha_rong", "tos_dich_vu"]
    for idx, field in enumerate(smp_fields, start=18):
        ws.cell(idx, 2).value = smp_overall[field]
        for area, col in area_cols_smp.items():
            ws.cell(idx, col).value = smp_by_area[area][field]
    for idx, field in enumerate(tos_fields, start=4):
        for area, col in area_cols_tos.items():
            ws.cell(idx, col).value = tos_by_area[area][field]
    for area, col in area_cols_tos.items():
        ws.cell(9, col).value = tos_by_area[area]["shipside"]
    wb.save(output)
    wb.close()
    summary = {
        "ok": True,
        "reportType": "total",
        "output": str(output),
        "inputs": inputs,
        "smp_overall": smp_overall,
        "smp_by_area": smp_by_area,
        "tos_by_area": tos_by_area,
        "filter_config": FILTER_CONFIG,
    }
    emit_progress(100, "Hoàn thành báo cáo tổng")
    report_json.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    return summary

def service_exclusion(text: Any) -> bool:
    return not any(filter_contains(key, text) for key in ["layNguyen", "haBai", "capRong", "traRong", "surchargeLift"])


def op_from_header(value: Any) -> str:
    t = norm_text(value)
    if t in ("cap rong", "nang rong"):
        return "cap_rong"
    if t in ("tra rong", "ha rong"):
        return "tra_rong"
    if t == "ha bai":
        return "ha_bai"
    if t == "lay nguyen":
        return "lay_nguyen"
    if t == "dich vu + dong rut":
        return "dich_vu"
    return t.replace(" ", "_")


def match_op(text: Any, op: str) -> bool:
    t = norm_text(text)
    if op == "dich_vu":
        return service_exclusion(t)
    if op == "cap_rong":
        return filter_contains("capRong", text)
    if op == "tra_rong":
        return filter_contains("traRong", text)
    if op == "ha_bai":
        return filter_contains("haBai", text)
    if op == "lay_nguyen":
        return filter_contains("layNguyen", text)
    return False


def ensure_valid_xlsx(path: Path, temp_dir: Path) -> Path:
    try:
        with zipfile.ZipFile(path, "r") as zf:
            names = set(zf.namelist())
            has_content_types = "[Content_Types].xml" in names
            has_bad_content_types = "[content_types].xml" in names
            has_shared = "xl/sharedStrings.xml" in names
            has_bad_shared = "xl/sharedstrings.xml" in names
            if has_content_types and (has_shared or not has_bad_shared):
                return path
            if not (has_bad_content_types or has_bad_shared):
                return path
    except zipfile.BadZipFile:
        return path
    fixed = temp_dir / f"{path.stem}-fixed.xlsx"
    with zipfile.ZipFile(path, "r") as zin, zipfile.ZipFile(fixed, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            name = item.filename
            data = zin.read(name)
            low = name.lower()
            if low == "[content_types].xml":
                name = "[Content_Types].xml"
            elif low == "xl/sharedstrings.xml":
                name = "xl/sharedStrings.xml"
            zout.writestr(name, data)
    return fixed


def read_table(path: Path, required_cols: list[str], temp_dir: Path) -> pd.DataFrame:
    path = ensure_valid_xlsx(path, temp_dir)
    try:
        df = pd.read_excel(path, dtype=str).fillna("")
        missing = missing_cols(df.columns, required_cols)
        if not missing:
            return df
    except Exception:
        pass
    raw = pd.read_excel(path, header=None, dtype=str).fillna("")
    req_norm = {norm_text(c) for c in required_cols}
    for idx, row in raw.iterrows():
        values = [str(x).strip() for x in row.tolist()]
        if req_norm.issubset({norm_text(x) for x in values}):
            df = raw.iloc[idx + 1 :].copy()
            df.columns = values
            return df.fillna("")
    raise ValueError("Thiếu cột: " + ", ".join(required_cols))


def missing_cols(columns: Any, required: list[str]) -> list[str]:
    existing = {norm_text(c) for c in columns}
    return [c for c in required if norm_text(c) not in existing]


def detect_input_slot(path: Path, temp_dir: Path) -> dict[str, Any]:
    rules = ["smp", "catos_nang_hang", "catos_ha_hang", "catos_dich_vu"]
    checked: list[dict[str, Any]] = []
    for key in rules:
        spec = INPUT_SLOTS[key]
        try:
            if key == "smp":
                validate_smp_headers(path)
                headers = spec["required"]
            else:
                df = read_table(path, spec["required"], temp_dir)
                headers = [str(c) for c in df.columns]
            return {"ok": True, "key": key, "headers": headers, "missing": []}
        except Exception as exc:
            checked.append({"key": key, "missing": spec["required"], "error": str(exc)})
    return {"ok": False, "key": None, "headers": [], "missing": checked}


def validate_inputs(inputs: dict[str, str], temp_dir: Path) -> list[dict[str, Any]]:
    errors = []
    for key, spec in INPUT_SLOTS.items():
        p = inputs.get(key)
        if not p:
            continue
        path = Path(p)
        if path.suffix.lower() != ".xlsx":
            errors.append({"slot": key, "label": spec["label"], "error": "Chỉ hỗ trợ file .xlsx"})
            continue
        if not path.exists():
            errors.append({"slot": key, "label": spec["label"], "error": "File không tồn tại"})
            continue
        try:
            if key == "smp":
                validate_smp_headers(path)
            else:
                df = read_table(path, spec["required"], temp_dir)
                miss = missing_cols(df.columns, spec["required"])
                if miss:
                    errors.append({"slot": key, "label": spec["label"], "error": "Thiếu cột", "missing": miss})
        except Exception as exc:
            errors.append({"slot": key, "label": spec["label"], "error": str(exc)})
    return errors


def validate_smp_headers(path: Path) -> None:
    # SMP exports used fixed positions in original verified workflow.
    wb = load_workbook(path, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    header = [cell.value for cell in next(ws.iter_rows(min_row=1, max_row=1))]
    wb.close()
    required = INPUT_SLOTS["smp"]["required"]
    miss = missing_cols(header, required)
    if miss:
        raise ValueError("Thiếu cột: " + ", ".join(miss))


def read_smp_records(path: Path) -> list[dict[str, str]]:
    wb = load_workbook(path, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    headers = [norm_text(v) for v in next(ws.iter_rows(min_row=1, max_row=1, values_only=True))]
    idx = {name: headers.index(norm_text(name)) for name in INPUT_SLOTS["smp"]["required"] if norm_text(name) in headers}
    records = []
    for row in ws.iter_rows(min_row=2, values_only=True):
        pin = row[idx["Số Pin"]] if idx["Số Pin"] < len(row) else None
        if not pin:
            continue
        container = row[idx["Số container"]] if idx["Số container"] < len(row) else ""
        phuong_an = row[idx["Phương án"]] if idx["Phương án"] < len(row) else ""
        nguoi_duyet = row[idx["Người duyệt lệnh"]] if idx["Người duyệt lệnh"] < len(row) else ""
        pin_s = str(pin).strip()
        records.append({
            "pin": pin_s,
            "container": "" if container is None else str(container).strip(),
            "pin_prefix": pin_s[:3].upper(),
            "phuong_an": norm_text(phuong_an),
            "employee": norm_code(nguoi_duyet),
        })
    wb.close()
    return records


def add_lenh(acc: dict, area: str, emp: Any, op: str, order_no: Any) -> None:
    emp_n = norm_code(emp)
    order = str(order_no or "").strip()
    if emp_n and order:
        acc.setdefault(area, {}).setdefault(emp_n, {}).setdefault(op, set()).add(order)


def add_box(acc: dict, area: str, emp: Any, op: str, container: Any) -> None:
    emp_n = norm_code(emp)
    cont = str(container or "").strip()
    if emp_n and cont:
        acc.setdefault(area, {}).setdefault(emp_n, {}).setdefault(op, 0)
        acc[area][emp_n][op] += 1


def build_sources(inputs: dict[str, str], temp_dir: Path) -> tuple[list[dict], dict, dict, list[dict]]:
    steps = []
    smp_records = []
    cv_lenh: dict = {}
    cv_box: dict = {}

    if inputs.get("smp"):
        smp_records = read_smp_records(Path(inputs["smp"]))
        steps.append({"step": "read_smp", "rows": len(smp_records)})
    else:
        steps.append({"step": "read_smp", "skipped": True})

    for key, spec in INPUT_SLOTS.items():
        if key == "smp" or not inputs.get(key):
            if key != "smp":
                steps.append({"step": "read_source", "slot": key, "label": spec["label"], "skipped": True})
            continue
        df = read_table(Path(inputs[key]), spec["required"], temp_dir)
        steps.append({"step": "read_source", "slot": key, "label": spec["label"], "rows": int(len(df))})
        kind = spec.get("kind")
        if kind == "vtos":
            for _, row in df.iterrows():
                add_lenh(cv_lenh, spec["area"], row.get("Người tạo", ""), spec["op"], row.get("Số lệnh", ""))
                add_box(cv_box, spec["area"], row.get("Người tạo", ""), spec["op"], row.get("Số container", ""))
        elif kind == "vtos_nang_ha":
            for _, row in df.iterrows():
                for op in ["cap_rong", "tra_rong", "ha_bai", "lay_nguyen"]:
                    if match_op(row.get("Tác nghiệp", ""), op):
                        add_lenh(cv_lenh, spec["area"], row.get("Người tạo", ""), op, row.get("Số lệnh", ""))
                        add_box(cv_box, spec["area"], row.get("Người tạo", ""), op, row.get("Số container", ""))
                        break
        elif kind == "catos_nh":
            for _, row in df.iterrows():
                fe = str(row.get("FE", "")).strip().upper()
                op = "cap_rong" if fe == "E" else "lay_nguyen" if fe == "F" else ""
                if op:
                    add_lenh(cv_lenh, "NDV", row.get("StaffCd", ""), op, row.get("Pickup Order No.", ""))
                    add_box(cv_box, "NDV", row.get("StaffCd", ""), op, row.get("Container No.", ""))
        elif kind == "catos_dv":
            for _, row in df.iterrows():
                add_lenh(cv_lenh, "NDV", row.get("Create User", ""), "dich_vu", row.get("SSR No.", ""))
                add_box(cv_box, "NDV", row.get("Create User", ""), "dich_vu", row.get("Container No.", ""))
        elif kind == "catos_hh":
            for _, row in df.iterrows():
                fe = str(row.get("FE", "")).strip().upper()
                op = "tra_rong" if fe == "E" else "ha_bai" if fe == "F" else ""
                if op:
                    add_lenh(cv_lenh, "NDV", row.get("Assigned User", ""), op, row.get("Job Order No (In)", ""))
                    if norm_text(row.get("Delivery", "")) != "direct delivery":
                        add_box(cv_box, "NDV", row.get("Assigned User", ""), op, row.get("Container No.", ""))
    return smp_records, cv_lenh, cv_box, steps


def fill_report(template: Path, output: Path, inputs: dict[str, str], report_json: Path, temp_dir: Path) -> dict:
    emit_progress(8, "Đang kiểm tra file đầu vào...")
    errors = validate_inputs(inputs, temp_dir)
    if errors:
        summary = {"ok": False, "errors": errors, "inputs": inputs}
        report_json.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        return summary

    emit_progress(18, "Đang chuẩn bị file mẫu...")
    shutil.copy2(template, output)
    emit_progress(28, "Đang đọc SMP / VTOS / CATOS...")
    smp_records, cv_lenh, cv_box, steps = build_sources(inputs, temp_dir)

    emit_progress(72, "Đang ghi dữ liệu vào báo cáo...")
    wb = load_workbook(output)
    ws = wb[wb.sheetnames[0]]
    results = []
    for block in BLOCKS:
        for r in range(block["start_row"], block["end_row"] + 1):
            emp = norm_code(ws[f"B{r}"].value)
            for c in range(4, 9):
                op = op_from_header(ws.cell(row=block["header_row"], column=c).value)
                pins = {rec["pin"] for rec in smp_records if rec["pin_prefix"] == block["smp_prefix"] and rec["employee"] == emp and match_op(rec["phuong_an"], op)}
                value = len(pins)
                ws.cell(row=r, column=c).value = value
                results.append({"cell": ws.cell(row=r, column=c).coordinate, "source": "SMP_THEO_LENH", "value": value, "area": block["area"], "employee": emp, "op": op})
            for c in range(9, 14):
                op = op_from_header(ws.cell(row=block["header_row"], column=c).value)
                value = sum(1 for rec in smp_records if rec["container"] and rec["pin_prefix"] == block["smp_prefix"] and rec["employee"] == emp and match_op(rec["phuong_an"], op))
                ws.cell(row=r, column=c).value = value
                results.append({"cell": ws.cell(row=r, column=c).coordinate, "source": "SMP_THEO_BOX", "value": value, "area": block["area"], "employee": emp, "op": op})
            for c in range(14, 19):
                op = op_from_header(ws.cell(row=block["header_row"], column=c).value)
                value = len(cv_lenh.get(block["area"], {}).get(emp, {}).get(op, set()))
                ws.cell(row=r, column=c).value = value
                results.append({"cell": ws.cell(row=r, column=c).coordinate, "source": "CATOS_VTOS_THEO_LENH", "value": value, "area": block["area"], "employee": emp, "op": op})
            for c in range(19, 24):
                op = op_from_header(ws.cell(row=block["header_row"], column=c).value)
                value = cv_box.get(block["area"], {}).get(emp, {}).get(op, 0)
                ws.cell(row=r, column=c).value = value
                results.append({"cell": ws.cell(row=r, column=c).coordinate, "source": "CATOS_VTOS_THEO_BOX", "value": value, "area": block["area"], "employee": emp, "op": op})

    emit_progress(92, "Đang lưu file báo cáo...")
    wb.save(output)
    wb.close()
    test = load_workbook(output, read_only=True, data_only=True)
    test.close()
    summary = {
        "ok": True,
        "output": str(output),
        "inputs": inputs,
        "steps": steps,
        "filter_config": FILTER_CONFIG,
        "sample_cells": {cell: next((x["value"] for x in results if x["cell"] == cell), None) for cell in ["D24", "H24", "M24", "N24", "R24", "S24", "W24"]},
        "results": results,
    }
    emit_progress(100, "Hoàn thành")
    report_json.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    return summary


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser()
    parser.add_argument("--template", required=True, type=Path)
    parser.add_argument("--employee-template", type=Path)
    parser.add_argument("--report-type", choices=["khp", "total"], default="khp")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--inputs-json")
    parser.add_argument("--inputs-file", type=Path)
    parser.add_argument("--filter-config-file", type=Path)
    parser.add_argument("--report-json", required=True, type=Path)
    parser.add_argument("--job-temp", required=True, type=Path)
    parser.add_argument("--detect-file", type=Path)
    parser.add_argument("--detect-files", nargs="*", type=Path)
    args = parser.parse_args()
    args.job_temp.mkdir(parents=True, exist_ok=True)
    args.report_json.parent.mkdir(parents=True, exist_ok=True)
    if args.detect_file:
        print(json.dumps(detect_input_slot(args.detect_file, args.job_temp), ensure_ascii=False))
        sys.exit(0)
    if args.detect_files:
        rows = []
        for file_path in args.detect_files:
            item = detect_input_slot(file_path, args.job_temp)
            item["path"] = str(file_path)
            item["name"] = file_path.name
            rows.append(item)
        print(json.dumps({"files": rows}, ensure_ascii=False))
        sys.exit(0)
    if args.inputs_file:
        inputs = json.loads(args.inputs_file.read_text(encoding="utf-8-sig"))
    else:
        inputs = json.loads(args.inputs_json or "{}")
    if args.filter_config_file and args.filter_config_file.exists():
        set_filter_config(json.loads(args.filter_config_file.read_text(encoding="utf-8-sig")))
    else:
        set_filter_config(None)
    emit_progress(3, "Bắt đầu xử lý...")
    if args.report_type == "total":
        if not args.employee_template:
            raise SystemExit("Thiếu --employee-template cho báo cáo tổng")
        summary = fill_total_report(args.template, args.employee_template, args.output, inputs, args.report_json, args.job_temp)
    else:
        summary = fill_report(args.template, args.output, inputs, args.report_json, args.job_temp)
    print(json.dumps({k: v for k, v in summary.items() if k != "results"}, ensure_ascii=False, indent=2))
    sys.exit(0 if summary.get("ok") else 2)


if __name__ == "__main__":
    main()
