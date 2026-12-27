"""Build a static Goldrich site from all CSV files under data/."""
from pathlib import Path
import csv
import hashlib
import json
import re
import sys
import shutil

ROOT = Path(__file__).resolve().parent

def fail(path, detail):
    raise ValueError(f"{path.name}: {detail}")

def load_rounds():
    rounds = {}
    files = sorted((ROOT / "data").glob("*.csv"))
    if not files:
        raise ValueError("data/ 폴더에 CSV 파일이 없습니다.")
    for path in files:
        groups = {}
        match = re.search(r"(?:round|라운드|r)[_ -]*(\d+)", path.stem, re.I)
        fallback = match.group(1) if match else path.stem
        with path.open(encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            headers = {h.strip().lower(): h for h in reader.fieldnames or []}
            def field(*vs):
                return next((headers[v] for v in vs if v in headers), None)
            nkey = field("number", "번호", "당첨번호", "winning_number")
            rkey = field("round", "라운드", "회차")
            if not nkey:
                fail(path, "number 열이 없습니다.")
            for row in reader:
                raw_r = (row.get(rkey) or fallback).strip()
                raw_n = (row.get(nkey) or "").strip()
                if not re.fullmatch(r"[0-9]+", raw_r) or not 1 <= int(raw_r) <= 35:
                    fail(path, f"줄 {reader.line_num}: 라운드는 1~35여야 합니다.")
                if not re.fullmatch(r"[0-9]+", raw_n) or not 1 <= int(raw_n) <= 9999999:
                    fail(path, f"줄 {reader.line_num}: 당첨번호 형식 오류")
                r, n = int(raw_r), int(raw_n)
                vals = groups.setdefault(r, set())
                if n in vals:
                    fail(path, f"{r}라운드 중복 번호 {n}")
                vals.add(n)
        if not groups:
            fail(path, "유효한 당첨번호가 없습니다.")
        for r, vals in groups.items():
            nums = sorted(vals)
            if len(nums) > 1000:
                fail(path, f"{r}라운드 당첨번호가 1000개를 초과합니다.")
            if r in rounds and nums != rounds[r]:
                fail(path, f"{r}라운드가 다른 CSV와 충돌합니다. 중복 파일을 확인하세요.")
            rounds[r] = nums
    return rounds

def build():
    rounds = load_rounds()
    # The original analyzer has a compatibility migration for the initial data.
    if not set(range(1, 10)) <= set(rounds):
        raise ValueError("기존 1~9라운드 CSV는 data 폴더에 보관해 주세요.")
    output = ROOT / "dist"
    output.mkdir(exist_ok=True)
    for filename in ("index.html", "style.css", "app.js", "favicon.png"):
        shutil.copyfile(ROOT / filename, output / filename)
    html_path = output / "index.html"
    html = html_path.read_text(encoding="utf-8")

    for asset in ("app.js", "style.css"):
        version = hashlib.sha256(
            (ROOT / asset).read_bytes()
        ).hexdigest()[:12]

        html = re.sub(
            rf'{re.escape(asset)}(?:\?[^"]*)?"',
            f'{asset}?v={version}"',
            html
        )

    html_path.write_text(html, encoding="utf-8")
    with (output / "rounds.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["round", "rank", "number", "published_revision"])
        for r, nums in sorted(rounds.items()):
            content = json.dumps(nums, separators=(",", ":"))
            revision = hashlib.sha256(content.encode()).hexdigest()
            for rank, n in enumerate(nums, start=1):
                writer.writerow([r, rank, n, revision if rank == 1 else ""])
            if len(nums) != 1000:
                print(f"주의: {r}라운드 {len(nums)}개 (1000개 미만, 예측 학습 제외)")
    (output / ".nojekyll").touch()
    print(f"배포 준비 완료: {len(rounds)}라운드, {sum(map(len, rounds.values())):,}개 번호")

if __name__ == "__main__":
    try:
        build()
    except (ValueError, OSError, UnicodeError) as exc:
        sys.exit(f"빌드 실패: {exc}")
