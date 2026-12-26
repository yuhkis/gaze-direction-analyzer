"""半径12通りと、左・左上の境界21通りの判定を比べます。

視線解析アプリの［CSVを保存］で保存したファイルを読みます。
"""
from pathlib import Path
from math import hypot, atan2, degrees
from collections import Counter
import csv

FILE = "my.csv"  # 保存したCSVの名前。このファイルと同じ場所に置く
RADII = list(range(1, 13))      # 目幅の1～12%
BOUNDARIES = list(range(10, 31)) # 10～30°
NAMES = ["左","左上","上","右上","右","右下","下","左下"]

def classify(angle, boundary):
    if not 0 < boundary < 45:
        raise ValueError("左と左上の境界は0°より大きく45°未満にします。")
    if angle is None:
        return "前"
    limits = [boundary,67.5,112.5,157.5,202.5,247.5,292.5,337.5]
    return NAMES[sum(angle >= b for b in limits) % 8]

def label(x, y, radius_pct, boundary):
    # x は本人の左、y は上が正。半径は目幅の何%かで指定します。
    if hypot(x, y) <= radius_pct / 100 + 1e-12:
        return "前"
    angle = degrees(atan2(y, x)) % 360
    return classify(angle, boundary)

def read_data(filename):
    """視線解析アプリの［CSVを保存］で保存したファイルを読みます。"""
    path = Path(__file__).resolve().parent / filename
    points, omitted = {}, Counter()
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if "方向集計対象" not in (reader.fieldnames or []):
            raise ValueError("このCSVは読めません。アプリの［CSVを保存］で保存したファイルを選んでください。")
        for r in reader:
            if r["方向集計対象"] != "1":
                omitted[r["方向集計除外理由"] or "対象外"] += 1
                continue
            # アプリの座標は%なので、目幅を1とした値に直します。
            points[float(r["解析時刻_ms"])] = float(r["本人左正_pct"])/100, float(r["上正_pct"])/100
    return dict(sorted(points.items())), omitted

def compare(points, radii=RADII, boundaries=BOUNDARIES):
    for radius in radii:
        for boundary in boundaries:
            labels = [label(x, y, radius, boundary) for x,y in points.values()]
            yield [radius, boundary, labels.count("前"), labels.count("左上"), *labels]

def report(filename=FILE):
    points, omitted = read_data(filename)
    print("分析",len(points),"件  除外",dict(omitted))
    if not points:
        raise ValueError("採用できる時刻がありません。")
    out = Path(__file__).resolve().parent / (Path(filename).stem + "_比較結果.csv")
    with out.open("w",encoding="utf-8-sig",newline="") as f:
        writer=csv.writer(f)
        writer.writerow(["半径%","左と左上の境界°","前の件数","左上の件数",*[f"{t/1000:g}秒" for t in points]])
        for row in compare(points):
            writer.writerow(row)
            if row[0] in (3,8) and row[1] in (10,12,22):
                print("半径",row[0],"% 境界",row[1],"°  前",row[2],"件  左上",row[3],"件")
    print(len(RADII)*len(BOUNDARIES),"通りを保存",out.name)

if __name__ == "__main__":
    try:
        report()
    except (ValueError, OSError) as e:
        print("確認してください。",e)

